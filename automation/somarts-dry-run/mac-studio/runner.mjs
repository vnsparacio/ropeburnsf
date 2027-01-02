import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { prepareForm } from '../production/form.mjs';
import { openChrome } from './chrome.mjs';

process.umask(0o077);
const dir = resolve(process.argv[2] ?? '.wrangler/mac-studio');
const profile = join(dir, 'chrome-production');

if (process.argv[3] === '--initialize-profile') {
  const context = await openChrome(profile, { offline: true });
  await context.close();
  console.info('Dedicated production Chrome profile initialized.');
} else {
  await run();
}

async function run() {
  const config = JSON.parse(readFileSync(join(dir, 'runner.json'), 'utf8'));
  if (process.argv[3] === '--preflight') {
    const context = await openChrome(profile);
    try {
      const form = await prepareForm(null, config.form, null, null, null, { context, inspect: true });
      await form.close();
      console.info(`Chrome account, invoice fields, and PDF upload verified. Response copy: ${form.responseCopy}. No submission attempted.`);
    } finally {
      await context.close().catch(() => {});
    }
    return;
  }

  const db = new DatabaseSync(join(dir, 'outcomes.sqlite'));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; CREATE TABLE IF NOT EXISTS outbox (lease TEXT PRIMARY KEY, body TEXT NOT NULL)');
  const getOutcome = db.prepare('SELECT body FROM outbox ORDER BY rowid LIMIT 1');
  const saveOutcome = db.prepare('INSERT INTO outbox VALUES (?, ?)');
  const removeOutcome = db.prepare('DELETE FROM outbox WHERE lease = ?');
  const post = (path, body) => send(config, path, body);
  let lastStatus;

  for (;;) {
    try {
      const pending = getOutcome.get();
      if (pending) {
        const outcome = JSON.parse(pending.body);
        const response = await post('/mac/finish', outcome);
        if (!['outcome_recorded', 'already_recorded'].includes(response.result)) throw new Error('Outcome not accepted');
        if (outcome.outcome === 'confirmed' && response.result === 'already_recorded' && response.phase !== 'confirmed') {
          throw new Error('Confirmed receipt requires reconciliation');
        }
        removeOutcome.run(outcome.leaseId);
      } else if (config.enableSubmission === true) {
        const job = await post('/mac/claim', {});
        if (job.result === 'ready') {
          const outcome = await execute(job, post, config);
          saveOutcome.run(outcome.leaseId, JSON.stringify(outcome));
        }
      }
      const status = config.enableSubmission === true ? 'Mac Studio runner is polling.' : 'Mac Studio runner is idle. Live submission disabled locally.';
      if (status !== lastStatus) console.info(status);
      lastStatus = status;
    } catch {
      const status = 'Mac Studio runner or receipt delivery needs attention.';
      if (status !== lastStatus) console.error(status);
      lastStatus = status;
    }
    await delay(8_000);
  }
}

async function send(config, path, body) {
  const origin = new URL(config.relayOrigin);
  if (origin.protocol !== 'https:' || origin.username || origin.password || origin.href !== origin.origin + '/') {
    throw new Error('Expected a private HTTPS relay origin');
  }
  const response = await fetch(new URL(path, origin), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Rope-Burn-Mac-Token': config.relayToken },
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(40_000),
  });
  if (!response.ok) throw new Error('Relay request failed');
  return response.json();
}

async function execute(job, post, config) {
  let context;
  let prepared;
  let attempted = false;
  try {
    if (job.form.formUrl !== config.form.formUrl || job.form.googleAccount !== config.form.googleAccount) {
      throw new Error('Unexpected form settings');
    }
    const pdf = Buffer.from(job.pdf, 'base64');
    if (pdf.length > 10_000_000 || pdf.subarray(0, 5).toString() !== '%PDF-') throw new Error('Invalid PDF');
    context = await openChrome(profile);
    prepared = await prepareForm(null, job.form, null, job.invoice, pdf, { context });
    const permission = await post('/mac/attempt', job.lease);
    if (permission.result !== 'submit_once') throw new Error('Submit was not authorized');
    attempted = true;
    const receipt = await prepared.submit();
    return { ...job.lease, outcome: 'confirmed', evidence: receipt.evidence };
  } catch {
    return { ...job.lease, outcome: attempted ? 'unconfirmed' : 'blocked' };
  } finally {
    try {
      if (prepared) await prepared.close();
      else if (context) await context.close();
    } catch {
      console.error('Mac Studio Chrome session needs attention.');
    }
  }
}
