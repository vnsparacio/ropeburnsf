import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { fillDummyForm } from './form.mjs';
import { approvalWebhook } from './webhook.mjs';

const secret = 'dummy-test-token';
const testTicketId = '11111111-2222-4333-8444-555555555555';

function approvalEvent({ token = secret, id = testTicketId, status = 'Approved' } = {}) {
  return new Request('https://worker.example.invalid/notion/approved', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-rope-burn-webhook-token': token },
    body: JSON.stringify({ data: { object: 'page', id, properties: { Status: { status: { name: status } } } } }),
  });
}

test('only an authenticated Approved event for the designated dummy ticket can launch the browser', async () => {
  const handler = approvalWebhook({ secret, testTicketId, runDryRun: () => assert.fail('Browser launched') });
  const wrongToken = await handler(approvalEvent({ token: 'wrong-test-token' }));
  assert.equal(wrongToken.status, 401);

  for (const event of [approvalEvent({ status: 'Needs review' }), approvalEvent({ id: 'other-ticket' })]) {
    const result = await handler(event);
    assert.deepEqual(await result.json(), { result: 'ignored', submitted: false });
  }
});

test('an Approved dummy event fills the offline browser fixture and attaches the PDF without submitting', async () => {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
  try {
    const handler = approvalWebhook({ secret, testTicketId, runDryRun: () => fillDummyForm(browser) });
    const result = await handler(approvalEvent());
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), {
      result: 'dry_run_verified',
      fieldsVerified: 12,
      invoicePdfAttached: true,
      responseCopySelected: true,
      submitted: false,
    });
  } finally {
    await browser.close();
  }
});
