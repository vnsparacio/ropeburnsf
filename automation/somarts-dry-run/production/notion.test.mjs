import assert from 'node:assert/strict';
import test from 'node:test';
import { notionClient, readInvoicePdf } from './notion.mjs';

test('invoice downloads refuse redirects with Workers-compatible fetch options', async (t) => {
  const fixture = { file: 'https://files.notion.so/synthetic-invoice.pdf' };
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    new Response(null, { status: 302, headers: { Location: 'https://example.invalid/redirected.pdf' } }));

  await assert.rejects(readInvoicePdf(fixture), /The original PDF is unreadable/);
  assert.equal(fetch.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url.href, fixture.file);
  assert.equal(options.redirect, 'manual');
});

const page = {
  id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
  last_edited_time: '2026-12-30T22:15:00.000Z',
  properties: { 'Review notes': { rich_text: [] } },
};
const actor = 'eeeeeeee-bbbb-4ccc-8ddd-aaaaaaaaaaaa';

test('approval keeps an audit note when the scoped integration cannot resolve a user', async (t) => {
  const unavailable = {
    code: 'object_not_found',
    message: 'Could not find user with ID: synthetic-user',
  };
  const responses = [
    Response.json(unavailable, { status: 404 }),
    Response.json(page),
    Response.json({ ...page, last_edited_time: '2026-12-30T22:16:00.000Z' }),
  ];
  const fetch = t.mock.method(globalThis, 'fetch', async () => responses.shift());
  const notion = notionClient('synthetic', 'synthetic');
  const active = await notion.startSubmission(page, actor, page.last_edited_time);

  assert.equal(active.last_edited_time, '2026-12-30T22:16:00.000Z');
  assert.equal(fetch.mock.callCount(), 3);
  const { properties } = JSON.parse(fetch.mock.calls[2].arguments[1].body);
  assert.equal(properties.Status.status.name, 'Submitting');
  assert.equal(properties['Approved on'].date.start, page.last_edited_time);
  assert.match(properties['Review notes'].rich_text[0].text.content, new RegExp(actor));
});

test('approval does not retry a missing page as a missing user', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ code: 'object_not_found', message: 'Could not find page' }, { status: 404 }));
  await assert.rejects(notionClient('synthetic', 'synthetic').startSubmission(page, actor, page.last_edited_time),
    /Notion request failed \(404\)/);
  assert.equal(fetch.mock.callCount(), 1);
});
