import assert from 'node:assert/strict';
import test from 'node:test';
import { approvalEvent, reviewedRequest, ReviewBlock } from './policy.mjs';

const source = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const database = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const approver = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const archived = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const fresh = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const now = Date.parse('2026-12-30T21:40:00Z');
const editedAt = '2026-12-30T21:39:50.000Z';
const config = {
  dataSourceId: source, databaseId: database, approvers: [approver], excludedTicketIds: [archived],
  excludedReferences: ['OLD-42'], excludedSources: ['previous123456'], launchAt: '2026-12-30T21:30:00Z',
  payee: 'Example Artist', billEmail: 'artist@example.invalid', w9AndContractFiscalYear: '2026-2027',
};
const rich = (value) => ({ rich_text: [{ plain_text: value }] });
const eventPayload = (id = fresh, actor = approver) => ({ data: {
  id, object: 'page', parent: { database_id: database }, last_edited_by: { id: actor }, last_edited_time: editedAt,
  properties: { Status: { status: { name: 'Approved' } } },
} });

function ticket() {
  return {
    ...eventPayload().data,
    parent: { data_source_id: source },
    created_time: '2026-12-30T21:35:00Z',
    properties: {
      Status: { status: { name: 'Approved' } },
      'Payee name': rich('Example Artist'), 'Payee mailing address': rich('123 Example Street, Example City, CA 00000'),
      'Bill.com email': { email: 'artist@example.invalid' }, 'Requester name': rich('Example Project Lead'),
      'Source email': { url: 'https://mail.google.com/mail/u/0/#all/newexample1234' },
      'Invoice number': rich('NEW-42'), 'Invoice date': { date: { start: '2026-12-30' } },
      'SOMArts invoice number': rich(''),
      'Amount due': { number: 42.5 }, Currency: { select: { name: 'USD' } },
      'Invoice file': { files: [{ type: 'file', name: 'invoice.pdf', file: { url: 'https://file.notion.so/dummy.pdf' } }] },
    },
  };
}

test('an explicit archived ID never becomes a submission event even if a reviewer changes it to Approved', () => {
  assert.equal(approvalEvent(eventPayload(archived), config, now), null);
  assert.equal(approvalEvent(eventPayload(fresh, archived), config, now), null);
  assert.equal(approvalEvent(eventPayload(), config, now + 16 * 60_000), null);
  assert.equal(approvalEvent(eventPayload(), config, now).id, fresh);
});

test('a copied historical charge is blocked even with a new source and assigned reference', () => {
  const guarded = { ...config, excludedCharges: [{ original: 'NEW-42', invoiceDate: '2026-12-30', amount: 42.5 }] };
  const event = approvalEvent(eventPayload(), guarded, now);
  const copy = ticket();
  copy.properties['SOMArts invoice number'] = rich('NEW-42-2');
  assert.throws(() => reviewedRequest(copy, event, guarded, now), ReviewBlock);
  const distinct = ticket();
  distinct.properties['Invoice number'] = rich('NEXT-43');
  assert.equal(reviewedRequest(distinct, event, guarded, now).reference, 'NEXT-43');
});

test('the Mac approval requires the reviewed fields and rejects edits within the same timestamp', () => {
  const guarded = { ...config, requireApprovalSnapshot: true };
  assert.equal(approvalEvent(eventPayload(), guarded, now), null);
  const page = ticket();
  const event = approvalEvent({ data: page }, guarded, now);
  assert.equal(reviewedRequest(page, event, guarded, now).reference, 'NEW-42');
  page.properties['Invoice file'].files[0].file.url += '?refreshed_signature=example';
  assert.equal(reviewedRequest(page, event, guarded, now).reference, 'NEW-42');
  page.properties['Amount due'].number = 43;
  assert.equal(reviewedRequest(page, event, guarded, now), null);
});

test('a pre-cutover invoice or ticket with any prior receipt is ignored after reapproval', () => {
  const event = approvalEvent(eventPayload(), config, now);
  const old = ticket();
  old.created_time = '2026-12-30T21:25:00Z';
  assert.equal(reviewedRequest(old, event, config, now), null);
  const alreadySent = ticket();
  alreadySent.properties['Submission evidence'] = { url: 'https://example.invalid/receipt' };
  assert.equal(reviewedRequest(alreadySent, event, config, now), null);
});

test('a copy of a submitted invoice with an excluded reference or source is blocked', () => {
  const event = approvalEvent(eventPayload(), config, now);
  const duplicateRef = ticket();
  duplicateRef.properties['SOMArts invoice number'] = rich('OLD-42');
  assert.throws(() => reviewedRequest(duplicateRef, event, config, now), ReviewBlock);
  const duplicateSource = ticket();
  duplicateSource.properties['Source email'] = { url: 'https://mail.google.com/mail/u/0/#all/previous123456' };
  assert.throws(() => reviewedRequest(duplicateSource, event, config, now), ReviewBlock);
});

test('a new reviewed invoice yields an exact address and PDF and an edited snapshot is ignored', () => {
  const event = approvalEvent(eventPayload(), config, now);
  const newTicket = ticket();
  const invoice = reviewedRequest(newTicket, event, config, now);
  assert.equal(invoice.address, '123 Example Street, Example City, CA 00000');
  assert.equal(invoice.reference, 'NEW-42');
  assert.equal(invoice.fileName, 'invoice.pdf');
  newTicket.last_edited_time = '2026-12-30T21:40:00.000Z';
  assert.equal(reviewedRequest(newTicket, event, config, now), null);
});
