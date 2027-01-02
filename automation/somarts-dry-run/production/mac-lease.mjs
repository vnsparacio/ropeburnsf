import { randomUUID } from 'node:crypto';
import { notionClient } from './notion.mjs';
import { ReviewBlock, idKey, isId } from './policy.mjs';

const leaseTime = 180_000;
const queueTime = 900_000;
const beforeSubmit = 'The Mac Studio stopped before Submit. Check the local Chrome session and review the ticket before reapproving.';
const afterSubmit = 'Submit may have been attempted. Check the shared inbox or SOMArts before any retry.';
const terminal = new Set(['blocked', 'ignored', 'unconfirmed', 'confirmed']);
const park = (job, phase, reason) => ({ event: job.event, leaseId: job.leaseId, phase, reason });
const result = (value, status = 200) => Response.json(value, { status });

export async function handleMacJob(queue, request, config, enabled) {
  const path = new URL(request.url).pathname;
  const db = queue.ctx.storage;
  const notion = notionClient(queue.env.NOTION_TOKEN, config.dataSourceId);
  if (path === '/mac/claim' && enabled) return claim(queue, db, notion, config);

  let body;
  try { body = await request.json(); } catch { return result({ error: 'invalid_request' }, 400); }
  if (!isId(body?.id) || !isId(body?.leaseId)) return result({ error: 'invalid_lease' }, 400);
  const key = 'job:' + idKey(body.id);
  const job = await db.get(key);
  if (!job || job.leaseId !== body.leaseId) return result({ error: 'invalid_lease' }, 409);

  if (path === '/mac/attempt' && enabled) {
    if (job.phase !== 'ready' || job.expires <= Date.now()) return result({ error: 'attempt_unavailable' }, 409);
    try {
      await queue.recheckJob(notion, job.event, job.activeVersion, job.invoice, job.snapshot);
    } catch (error) {
      const reason = error instanceof ReviewBlock ? error.message : beforeSubmit;
      await replace(db, key, job, park(job, 'blocked', reason));
      return result({ error: 'invoice_not_current' }, 409);
    }
    const attempted = { ...park(job, 'attempted'), expires: Date.now() + leaseTime };
    if (!await replace(db, key, job, attempted)) return result({ error: 'attempt_unavailable' }, 409);
    return result({ result: 'submit_once' });
  }

  if (path !== '/mac/finish') return result({ error: 'submission_disabled' }, 409);
  if (terminal.has(job.phase)) return result({ result: 'already_recorded', phase: job.phase });
  const receiptUrl = config.formUrl.replace(/\/viewform$/, '/formResponse');
  let outcome;
  if (job.phase === 'attempted') {
    outcome = body.outcome === 'confirmed' && body.evidence === receiptUrl
      ? { ...park(job, 'confirmed'), receipt: { date: new Date().toISOString(), evidence: receiptUrl } }
      : park(job, 'unconfirmed', afterSubmit);
  } else if (job.phase === 'ready' && body.outcome === 'blocked') {
    outcome = park(job, 'blocked', beforeSubmit);
  } else {
    return result({ error: 'invalid_outcome' }, 409);
  }
  if (!await replace(db, key, job, outcome)) return result({ error: 'lease_changed' }, 409);
  await db.setAlarm(Date.now());
  return result({ result: 'outcome_recorded' });
}

async function claim(queue, db, notion, config) {
  const leased = await db.transaction(async (txn) => {
    const pending = await txn.list({ prefix: 'pending:', limit: 100 });
    for (const pendingKey of pending.keys()) {
      const key = pendingKey.replace(/^pending:/, 'job:');
      const job = await txn.get(key);
      if (job.phase !== 'queued' || Date.now() - job.event.updated >= queueTime) continue;
      const running = { ...job, phase: 'running', leaseId: randomUUID(), expires: Date.now() + leaseTime };
      await txn.put(key, running);
      return { key, running };
    }
    return null;
  });
  if (!leased) return result({ result: 'idle' });
  if (await db.getAlarm() === null) await db.setAlarm(Date.now() + 5_000);

  const { key, running } = leased;
  try {
    const work = await queue.prepareJob(running.event, config, notion);
    if (!work) {
      await replace(db, key, running, park(running, 'ignored'));
      return result({ result: 'ignored' });
    }
    const { invoice, pdf, activeVersion, snapshot } = work;
    const { file, ...formInvoice } = invoice;
    const ready = { ...running, phase: 'ready', activeVersion, snapshot, invoice: formInvoice };
    if (!await replace(db, key, running, ready)) return result({ error: 'lease_changed' }, 409);
    const { formUrl, googleAccount, project, expenseAccount, expenseDescription } = config;
    return result({
      result: 'ready',
      lease: { id: running.event.id, leaseId: running.leaseId },
      form: { formUrl, googleAccount, project, expenseAccount, expenseDescription },
      invoice: formInvoice,
      pdf: Buffer.from(pdf).toString('base64'),
    });
  } catch (error) {
    const reason = error instanceof ReviewBlock ? error.message : beforeSubmit;
    await replace(db, key, running, park(running, 'blocked', reason));
    return result({ result: 'blocked' });
  }
}

async function replace(db, key, expected, next) {
  return db.transaction(async (txn) => {
    const current = await txn.get(key);
    if (current?.phase !== expected.phase || current.leaseId !== expected.leaseId ||
        current.event.updated !== expected.event.updated) return false;
    await txn.put(key, next);
    return true;
  });
}

export async function serviceMacQueue(queue, config, enabled) {
  const db = queue.ctx.storage;
  const pending = await db.list({ prefix: 'pending:', limit: 100 });
  if (!pending.size) return;
  const notion = notionClient(queue.env.NOTION_TOKEN, config.dataSourceId);
  for (const pendingKey of pending.keys()) {
    const key = pendingKey.replace(/^pending:/, 'job:');
    let job = await db.get(key);
    const expired = job.phase === 'queued' ? job.event.updated + queueTime <= Date.now() : job.expires <= Date.now();
    if (!terminal.has(job.phase) && (expired || !enabled)) {
      const next = job.phase === 'attempted' ? park(job, 'unconfirmed', afterSubmit) : park(job, 'blocked', beforeSubmit);
      if (!await replace(db, key, job, next)) continue;
      job = next;
    }
    if (!terminal.has(job.phase)) continue;
    try {
      await queue.report(job, notion);
      await db.transaction(async (txn) => {
        const current = await txn.get(key);
        if (current.event.updated !== job.event.updated || current.phase !== job.phase) return;
        await txn.put(key, { ...current, reported: true });
        await txn.delete(pendingKey);
      });
    } catch {
      console.error('SOMArts outcome could not be written to Notion. Retrying the write only.');
    }
  }
  if ((await db.list({ prefix: 'pending:', limit: 1 })).size) await db.setAlarm(Date.now() + 10_000);
}
