import assert from 'node:assert/strict';
import test from 'node:test';
import { handleMacJob, serviceMacQueue } from './mac-lease.mjs';
import { idKey } from './policy.mjs';

const id = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const key = 'job:' + idKey(id);
const pendingKey = 'pending:' + idKey(id);
const config = { formUrl: 'https://docs.google.com/forms/d/e/synthetic/viewform' };

function storage(rows) {
  let transactions = Promise.resolve();
  let alarm = null;
  const db = {
    async get(name) { return rows.get(name); },
    async put(name, value) { rows.set(name, value); },
    async delete(name) { rows.delete(name); },
    async list({ prefix }) { return new Map([...rows].filter(([key]) => key.startsWith(prefix))); },
    async getAlarm() { return alarm; },
    async setAlarm(date) { alarm = date; },
    transaction(callback) {
      const result = transactions.then(() => callback(db));
      transactions = result.catch(() => {});
      return result;
    },
  };
  return db;
}

function queue(rows) {
  return {
    ctx: { storage: storage(rows) },
    env: {},
    async prepareJob() {
      return { invoice: { file: 'synthetic', reference: 'TEST' }, pdf: Buffer.from('%PDF-synthetic'),
        activeVersion: 'test-version', snapshot: 'test-snapshot' };
    },
    async recheckJob() {},
    reports: [],
    async report(job) { this.reports.push(job); },
  };
}

function eventRow() {
  return { event: { id, updated: Date.now() }, phase: 'queued' };
}

async function request(queue, operation, body = {}) {
  return handleMacJob(queue, new Request('https://relay.invalid/mac/' + operation, {
    method: 'POST', body: JSON.stringify(body),
  }), config, true);
}

test('one Mac lease can authorize one attempt and receipt replay only records the outcome', async () => {
  const rows = new Map([[key, eventRow()], [pendingKey, true]]);
  const firstRunner = queue(rows);
  const claims = await Promise.all([request(firstRunner, 'claim'), request(firstRunner, 'claim')]);
  const results = await Promise.all(claims.map((response) => response.json()));
  assert.deepEqual(results.map(({ result }) => result).sort(), ['idle', 'ready']);
  const { lease } = results.find(({ result }) => result === 'ready');

  const attempts = await Promise.all([request(firstRunner, 'attempt', lease), request(firstRunner, 'attempt', lease)]);
  assert.deepEqual(attempts.map(({ status }) => status).sort(), [200, 409]);
  assert.equal(rows.get(key).phase, 'attempted');

  const restarted = queue(rows);
  assert.equal((await request(restarted, 'attempt', lease)).status, 409);
  const finished = { ...lease, outcome: 'confirmed', evidence: config.formUrl.replace('viewform', 'formResponse') };
  assert.equal((await (await request(restarted, 'finish', finished)).json()).result, 'outcome_recorded');
  await serviceMacQueue(restarted, config, true);
  assert.equal(restarted.reports[0].phase, 'confirmed');
  assert.equal(rows.has(pendingKey), false);
  assert.equal((await (await request(restarted, 'finish', finished)).json()).phase, 'confirmed');
  assert.equal((await (await request(restarted, 'claim')).json()).result, 'idle');
});

test('a lost Mac lease is unconfirmed once an attempt has been authorized', async () => {
  const rows = new Map([[key, eventRow()], [pendingKey, true]]);
  const beforeRestart = queue(rows);
  const { lease } = await (await request(beforeRestart, 'claim')).json();
  assert.equal((await request(beforeRestart, 'attempt', lease)).status, 200);
  rows.get(key).expires = Date.now() - 1;

  const restarted = queue(rows);
  await serviceMacQueue(restarted, config, true);
  assert.equal(restarted.reports[0].phase, 'unconfirmed');
  assert.equal((await request(restarted, 'attempt', lease)).status, 409);
  assert.equal((await (await request(restarted, 'claim')).json()).result, 'idle');
});
