import { DurableObject } from 'cloudflare:workers';
import { connect, launch } from '@cloudflare/playwright';
import { prepareForm, verifyAccount } from './form.mjs';
import { notionClient, readInvoicePdf } from './notion.mjs';
import { handleMacJob, serviceMacQueue } from './mac-lease.mjs';
import {
  APPROVED, BLOCKED, SUBMITTED, SUBMITTING, UNCONFIRMED, ReviewBlock, approvalEvent, approvalSnapshot, authorized,
  digestPdf, hasSubmission, idKey, isId, reviewedRequest, statusValue,
} from './policy.mjs';

const json = (value, status = 200) => Response.json(value, { status });
const enabled = (env) => env.ENABLE_SUBMISSION === 'enabled';
const usesMac = (env) => env.BROWSER_EXECUTION === 'mac-studio';

function settings(env) {
  const config = JSON.parse(env.SUBMISSION_CONFIG);
  const form = new URL(config.formUrl);
  if (form.origin !== 'https://docs.google.com' || !/^\/forms\/d\/e\/[A-Za-z0-9_-]+\/viewform$/.test(form.pathname) ||
      form.search || form.hash || !isId(config.dataSourceId) || !isId(config.databaseId) ||
      !Array.isArray(config.approvers) || !config.approvers.length || !config.approvers.every(isId) ||
      !Array.isArray(config.excludedTicketIds) || !config.excludedTicketIds.length || !config.excludedTicketIds.every(isId) ||
      !Array.isArray(config.excludedReferences) || !config.excludedReferences.length ||
      !Array.isArray(config.excludedSources) || !config.excludedSources.length || !Number.isFinite(Date.parse(config.launchAt))) {
    throw new Error('Invalid production configuration');
  }
  if (usesMac(env)) {
    config.requireApprovalSnapshot = true;
    if (!config.excludedCharges?.length || !config.excludedPdfDigests?.length) throw new Error('Missing historical charge protection');
  }
  return config;
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === '/health' && request.method === 'GET') {
      return json({ formSubmissionEnabled: enabled(env), browserExecution: usesMac(env) ? 'mac-studio' : 'hosted' });
    }
    if (request.method !== 'POST') return json({ error: 'not_found' }, 404);
    const queue = env.SUBMISSIONS.get(env.SUBMISSIONS.idFromName('invoice-submissions'));
    if (['/mac/claim', '/mac/attempt', '/mac/finish'].includes(path)) {
      if (!usesMac(env)) return json({ error: 'not_found' }, 404);
      if (!authorized(request, 'X-Rope-Burn-Mac-Token', env.MAC_RUNNER_TOKEN)) return json({ error: 'unauthorized' }, 401);
      if (!enabled(env) && path !== '/mac/finish') return json({ result: 'submission_disabled' });
      return queue.fetch(request);
    }
    if (path === '/admin/session' || path === '/admin/preflight') {
      if (!authorized(request, 'X-Rope-Burn-Admin', env.SUBMISSION_ADMIN_TOKEN)) return json({ error: 'unauthorized' }, 401);
      return queue.fetch(request);
    }
    if (path !== '/notion/approved') return json({ error: 'not_found' }, 404);
    if (!authorized(request, 'X-Rope-Burn-Webhook-Token', env.NOTION_WEBHOOK_TOKEN)) return json({ error: 'unauthorized' }, 401);
    let payload;
    try { payload = await request.json(); } catch { return json({ error: 'invalid_event' }, 400); }
    const event = approvalEvent(payload, settings(env));
    if (!event) return json({ result: 'ignored' });
    if (!enabled(env)) return json({ result: 'submission_disabled' });
    return queue.fetch('https://internal.invalid/enqueue', { method: 'POST', body: JSON.stringify(event) });
  },
};

export class SubmissionQueue extends DurableObject {
  async fetch(request) {
    const path = new URL(request.url).pathname;
    const config = settings(this.env);
    if (path.startsWith('/mac/') && usesMac(this.env)) return handleMacJob(this, request, config, enabled(this.env));
    if (path === '/admin/session') return this.captureSession(request, config);
    if (path === '/admin/preflight') return this.preflight(config);
    if (path !== '/enqueue') return json({ error: 'not_found' }, 404);
    if (!enabled(this.env) || (usesMac(this.env) ? !this.env.MAC_RUNNER_TOKEN : !await this.ctx.storage.get('google'))) {
      return json({ error: 'submission_unavailable' }, 503);
    }

    const event = await request.json();
    const key = idKey(event.id);
    const queued = await this.ctx.storage.transaction(async (txn) => {
      const existing = await txn.get(`job:${key}`);
      if (existing && (!['blocked', 'ignored'].includes(existing.phase) || !existing.reported || existing.event.updated >= event.updated)) return false;
      await txn.put({ [`job:${key}`]: { event, phase: 'queued' }, [`pending:${key}`]: true });
      return true;
    });
    if (queued || await this.ctx.storage.get(`pending:${key}`)) await this.ctx.storage.setAlarm(Date.now());
    return json({ result: queued ? 'queued' : 'already_recorded' }, queued ? 202 : 200);
  }

  async captureSession(request, config) {
    const { sessionId } = await request.json();
    if (!isId(sessionId)) return json({ error: 'invalid_browser_session' }, 400);
    let browser;
    try {
      browser = await connect(this.env.BROWSER, sessionId);
      const contexts = browser.contexts();
      if (contexts.length !== 1) return json({ error: 'expected_one_sign_in_context' }, 409);
      const page = contexts[0].pages().find((candidate) => candidate.url().startsWith(config.formUrl));
      if (!page) return json({ error: 'open_the_configured_form_in_the_signed_in_browser' }, 409);
      await verifyAccount(page, config);
      const state = await contexts[0].storageState({ indexedDB: true });
      if (!state.cookies.length) return json({ error: 'no_signed_in_state' }, 409);
      await this.ctx.storage.put('google', state);
      return json({ browserSessionSaved: true });
    } catch (error) {
      return json({ error: error instanceof ReviewBlock ? error.message : 'could_not_capture_browser_session' }, 409);
    } finally {
      if (browser) await browser.close().catch(() => {});
    }
  }

  async preflight(config) {
    const storageState = await this.ctx.storage.get('google');
    if (!storageState) return json({ error: 'no_google_session' }, 409);
    let browser;
    try {
      browser = await launch(this.env.BROWSER);
      const form = await prepareForm(browser, config, storageState, null, null, { inspect: true });
      await form.close();
      return json({ accountAndFormVerified: true, submitted: false });
    } catch (error) {
      return json({ error: error instanceof ReviewBlock ? error.message : 'browser_preflight_failed', submitted: false }, 409);
    } finally {
      if (browser) await browser.close().catch(() => {});
    }
  }

  async alarm() {
    if (usesMac(this.env)) return serviceMacQueue(this, settings(this.env), enabled(this.env));
    const pending = await this.ctx.storage.list({ prefix: 'pending:', limit: 1 });
    if (!pending.size) return;
    const pendingKey = pending.keys().next().value;
    const key = pendingKey.slice('pending:'.length);
    const jobKey = `job:${key}`;
    const config = settings(this.env);
    const notion = notionClient(this.env.NOTION_TOKEN, config.dataSourceId);
    let job = await this.ctx.storage.get(jobKey);
    if (job.phase === 'queued' && enabled(this.env)) await this.process(jobKey, job, config, notion);
    job = await this.ctx.storage.get(jobKey);

    if (job.phase === 'running' || job.phase === 'queued') {
      job = { ...job, phase: 'blocked', reason: 'The worker stopped before attempting submission. Review and reapprove the ticket when ready.' };
      await this.ctx.storage.put(jobKey, job);
    } else if (job.phase === 'attempted') {
      job = { ...job, phase: 'unconfirmed', reason: 'Submit was attempted without a verified confirmation. Check the shared inbox or SOMArts before any retry.' };
      await this.ctx.storage.put(jobKey, job);
    }

    try {
      await this.report(job, notion);
      await this.ctx.storage.put(jobKey, { ...job, reported: true });
      await this.ctx.storage.delete(pendingKey);
      if ((await this.ctx.storage.list({ prefix: 'pending:', limit: 1 })).size) await this.ctx.storage.setAlarm(Date.now());
    } catch {
      console.error('SOMArts outcome could not be written to Notion. Retrying the write only.');
      await this.ctx.storage.setAlarm(Date.now() + 60_000);
    }
  }

  async process(jobKey, job, config, notion) {
    const { event } = job;
    let browser;
    let prepared;
    await this.ctx.storage.put(jobKey, { ...job, phase: 'running' });
    try {
      const work = await this.prepareJob(event, config, notion);
      if (!work) {
        await this.ctx.storage.put(jobKey, { ...job, phase: 'ignored' });
        return;
      }
      const { invoice, pdf, activeVersion, snapshot } = work;
      const storageState = await this.ctx.storage.get('google');
      if (!storageState) throw new ReviewBlock('Reconnect the shared Google account in the hosted browser.');
      browser = await launch(this.env.BROWSER);
      prepared = await prepareForm(browser, config, storageState, invoice, pdf);

      await this.recheckJob(notion, event, activeVersion, invoice, snapshot);
      await this.ctx.storage.put(jobKey, { ...job, phase: 'attempted' });
      const receipt = await prepared.submit();
      await this.ctx.storage.put(jobKey, { ...job, phase: 'confirmed', receipt });
      console.info('SOMArts confirmed a new approved invoice.');
    } catch (error) {
      const saved = await this.ctx.storage.get(jobKey);
      if (saved.phase !== 'attempted' && saved.phase !== 'confirmed') {
        const reason = error instanceof ReviewBlock ? error.message : 'The form or original PDF could not be verified. Review the ticket and hosted browser sign-in.';
        await this.ctx.storage.put(jobKey, { ...job, phase: 'blocked', reason });
        console.error('Approved SOMArts submission stopped before Submit.');
      }
    } finally {
      if (prepared) await prepared.close().catch(() => {});
      if (browser) await browser.close().catch(() => {});
    }
  }

  async prepareJob(event, config, notion) {
    const page = await notion.page(event.id);
    const invoice = reviewedRequest(page, event, config);
    if (!invoice) return null;
    const snapshot = approvalSnapshot(page);
    if (!snapshot) throw new ReviewBlock('Review the approved invoice and original PDF.');
    await notion.checkPriorSubmission(page.id, invoice);
    const pdf = await readInvoicePdf(invoice);
    const digest = digestPdf(pdf);
    if (config.excludedPdfDigests?.includes(digest)) throw new ReviewBlock('This exact PDF belongs to a submitted request. Reconcile it in Notion.');
    const keys = [`reference:${invoice.reference}`, `source:${invoice.sourceKey}`, `pdf:${digest}`];
    const allowed = await this.ctx.storage.transaction(async (txn) => {
      const claims = await txn.get(keys);
      const owner = idKey(event.id);
      if (Array.from(claims.values()).some((id) => id !== owner)) return false;
      await txn.put(Object.fromEntries(keys.map((key) => [key, owner])));
      return true;
    });
    if (!allowed) throw new ReviewBlock('This invoice, reference, or source has already been claimed. Reconcile the existing request.');
    const active = await notion.update(page, {
      Status: { status: { name: SUBMITTING } },
      'Approved by': { people: [{ object: 'user', id: event.actor }] },
      'Approved on': { date: { start: event.editedAt } },
    });
    return { invoice, pdf, activeVersion: active.last_edited_time, snapshot };
  }

  async recheckJob(notion, event, activeVersion, invoice, snapshot) {
    const page = await notion.page(event.id);
    if (statusValue(page) !== SUBMITTING || page.last_edited_time !== activeVersion ||
        page.properties['Submission evidence']?.url || page.properties['Submitted on']?.date ||
        approvalSnapshot(page) !== snapshot) {
      throw new ReviewBlock('The approved ticket changed during form preparation. Review it before continuing.');
    }
    await notion.checkPriorSubmission(event.id, invoice);
  }

  async report(job, notion) {
    if (job.reported || job.phase === 'ignored') return;
    const page = await notion.page(job.event.id);
    const marker = `[SOMArts run ${job.event.updated}]`;
    if (page.properties['Review notes']?.rich_text.some((part) => part.plain_text.includes(marker))) return;
    if (job.phase === 'confirmed') {
      await notion.note(page, SUBMITTED, `${marker} Google Forms displayed “Your response has been recorded.” Check the shared inbox for the emailed response copy.`, {
        'Submitted on': { date: { start: job.receipt.date } },
        'Submission evidence': { url: job.receipt.evidence },
      });
    } else if (job.phase === 'unconfirmed') {
      await notion.note(page, UNCONFIRMED, `${marker} ${job.reason}`);
    } else if (!hasSubmission(page) || statusValue(page) === SUBMITTING) {
      const state = statusValue(page);
      if ([APPROVED, SUBMITTING].includes(state)) await notion.note(page, BLOCKED, `${marker} ${job.reason}`);
    }
  }
}
