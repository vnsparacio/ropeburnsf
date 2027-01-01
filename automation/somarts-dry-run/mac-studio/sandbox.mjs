import { createServer } from 'node:http';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fillDummyForm } from '../form.mjs';
import { approvalWebhook } from '../webhook.mjs';
import { openChrome } from './chrome.mjs';

process.umask(0o077);
const privateDir = resolve(process.argv[2] ?? '.wrangler/mac-studio');
const { TEST_TICKET_ID, NOTION_WEBHOOK_TOKEN } = JSON.parse(
  readFileSync(join(privateDir, '../dry-run-private/deployment.json'), 'utf8'),
);
const ledger = new DatabaseSync(join(privateDir, 'sandbox.sqlite'));
ledger.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; CREATE TABLE IF NOT EXISTS approvals (version TEXT PRIMARY KEY, outcome TEXT NOT NULL)");
const claim = ledger.prepare("INSERT OR IGNORE INTO approvals VALUES (?, 'running')");
const record = ledger.prepare('UPDATE approvals SET outcome = ? WHERE version = ?');
let busy = false;

const server = createServer(async (incoming, outgoing) => {
  try {
    const body = await readWebhookBody(incoming);
    const request = new Request('http://127.0.0.1' + incoming.url, {
      method: incoming.method, headers: incoming.headers, body,
    });
    const response = await approvalWebhook({
      secret: NOTION_WEBHOOK_TOKEN,
      testTicketId: TEST_TICKET_ID,
      async runDryRun() {
        const { data } = await request.json();
        const version = data.last_edited_time;
        if (!Number.isFinite(Date.parse(version))) throw new Error('Missing approval version');
        if (busy || !claim.run(version).changes) return { result: 'already_recorded', submitted: false };
        busy = true;
        try {
          const context = await openChrome(join(privateDir, 'chrome-sandbox'), { offline: true });
          const verified = await fillDummyForm(null, { context, screenshot: join(privateDir, 'sandbox-form.png') });
          const result = { ...verified, runner: 'Mac Studio / Google Chrome', approvalVersion: version,
            recordedAt: new Date().toISOString() };
          const resultPath = join(privateDir, 'sandbox-result.json');
          writeFileSync(resultPath + '.tmp', JSON.stringify(result, null, 2) + '\n');
          renameSync(resultPath + '.tmp', resultPath);
          record.run('verified', version);
          return result;
        } catch (error) {
          record.run('failed', version);
          console.error('Sandbox Chrome did not complete the fixture.', error.name);
          throw error;
        } finally {
          busy = false;
        }
      },
    })(request.clone());
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(await response.text());
  } catch {
    outgoing.writeHead(400).end();
  }
});

async function readWebhookBody(request) {
  if (request.method !== 'POST') return undefined;
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 64_000) throw new Error('Webhook too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

server.requestTimeout = 10_000;
server.listen(38741, '127.0.0.1', () => {
  console.info('Mac Studio sandbox ready. Live submission disabled.');
});
