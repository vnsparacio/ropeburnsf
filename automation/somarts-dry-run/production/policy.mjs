import { createHash, timingSafeEqual } from 'node:crypto';

export const APPROVED = 'Approved';
export const SUBMITTING = 'Submitting';
export const BLOCKED = 'Submission blocked';
export const UNCONFIRMED = 'Submission unconfirmed';
export const SUBMITTED = 'Submitted';

export const idKey = (value) => typeof value === 'string' ? value.replaceAll('-', '').toLowerCase() : '';
export const isId = (value) => /^[a-f0-9]{32}$/.test(idKey(value));
export const textValue = (property) => (property?.rich_text ?? []).map((part) => part.plain_text).join('').trim();
export const statusValue = (page) => page?.properties?.Status?.status?.name;
export const digestPdf = (bytes) => createHash('sha256').update(new Uint8Array(bytes)).digest('hex');

const reviewFields = {
  'Payee name': textValue,
  'Payee mailing address': textValue,
  'Bill.com email': (p) => p.email,
  'Requester name': textValue,
  'Source email': (p) => p.url,
  'Invoice number': textValue,
  'Invoice date': (p) => p.date?.start,
  'SOMArts invoice number': textValue,
  'Amount due': (p) => p.number,
  Currency: (p) => p.select?.name,
  'Invoice file': (p) => p.files?.map(({ name, type, file }) => {
    const url = file?.url && new URL(file.url);
    return [name, type, url && url.origin + url.pathname];
  }),
};

export function approvalSnapshot(page) {
  const props = page?.properties;
  if (!props || !Object.keys(reviewFields).every((name) => Object.hasOwn(props, name))) return null;
  try {
    const values = Object.entries(reviewFields).map(([name, extract]) => extract(props[name]));
    return createHash('sha256').update(JSON.stringify(values)).digest('hex');
  } catch {
    return null;
  }
}

export function authorized(request, name, secret) {
  const actual = request.headers.get(name);
  if (!actual || !secret) return false;
  const left = Buffer.from(actual);
  const right = Buffer.from(secret);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function approvalEvent(payload, config, now = Date.now()) {
  const page = payload?.data;
  const parent = page?.parent?.data_source_id ?? page?.parent?.database_id;
  const actor = page?.last_edited_by?.id;
  const updated = Date.parse(page?.last_edited_time);
  const matchesParent = [config.dataSourceId, config.databaseId].some((id) => isId(id) && idKey(id) === idKey(parent));
  if (page?.object !== 'page' || !isId(page.id) || !matchesParent || statusValue(page) !== APPROVED ||
      !config.approvers.some((id) => idKey(id) === idKey(actor)) || !Number.isFinite(updated) ||
      updated > now + 60_000 || now - updated > 15 * 60_000 || updated < Date.parse(config.launchAt) ||
      config.excludedTicketIds.some((id) => idKey(id) === idKey(page.id))) return null;
  const snapshot = config.requireApprovalSnapshot ? approvalSnapshot(page) : null;
  if (config.requireApprovalSnapshot && !snapshot) return null;
  return { id: page.id, actor, updated, editedAt: page.last_edited_time, snapshot };
}

export function hasSubmission(page) {
  const props = page.properties;
  return [SUBMITTED, 'Paid', UNCONFIRMED, SUBMITTING].includes(statusValue(page)) || Boolean(
    props['Submitted on']?.date || props['Submission evidence']?.url ||
    props['Payment confirmed on']?.date || props['Payment evidence']?.url,
  );
}

function gmailMessageKey(source) {
  try {
    const url = new URL(source);
    const key = url.hash.split('/').at(-1);
    return url.origin === 'https://mail.google.com' && /^[A-Za-z0-9_-]{12,}$/.test(key) ? key : '';
  } catch {
    return '';
  }
}

function currentFiscalYear(now) {
  const date = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: 'numeric' })
    .formatToParts(new Date(now));
  const year = Number(date.find((part) => part.type === 'year').value);
  const month = Number(date.find((part) => part.type === 'month').value);
  const start = month >= 7 ? year : year - 1;
  return `${start}-${start + 1}`;
}

export class ReviewBlock extends Error {}

export function reviewedRequest(page, event, config, now = Date.now()) {
  if (config.excludedTicketIds.some((id) => idKey(id) === idKey(page.id)) || hasSubmission(page) ||
      Date.parse(page.created_time) < Date.parse(config.launchAt)) return null;
  if (statusValue(page) !== APPROVED || page.last_edited_time !== event.editedAt ||
      idKey(page.last_edited_by?.id) !== idKey(event.actor) ||
      idKey(page.parent?.data_source_id) !== idKey(config.dataSourceId) ||
      (event.snapshot && event.snapshot !== approvalSnapshot(page))) return null;

  const props = page.properties;
  const payee = textValue(props['Payee name']);
  const address = textValue(props['Payee mailing address']);
  const billEmail = props['Bill.com email']?.email?.trim().toLowerCase();
  const requester = textValue(props['Requester name']);
  const sourceEmail = props['Source email']?.url;
  const sourceKey = gmailMessageKey(sourceEmail);
  const original = textValue(props['Invoice number']);
  const invoiceDate = props['Invoice date']?.date?.start;
  const reference = textValue(props['SOMArts invoice number']) || original || invoiceDate;
  const amount = props['Amount due']?.number;
  const files = props['Invoice file']?.files ?? [];
  const file = files[0];
  if (payee !== config.payee || billEmail !== config.billEmail) throw new ReviewBlock('Verify the enrolled payee and Bill.com address.');
  if (!address || /^on\s+file$/i.test(address)) throw new ReviewBlock('Verify the full payee mailing address on the invoice.');
  if (!requester || !sourceKey || !/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate || '') || !reference) {
    throw new ReviewBlock('Verify the requester, source email, invoice date and reference.');
  }
  if (props.Currency?.select?.name !== 'USD' || !Number.isFinite(amount) || amount <= 0 || Number(amount.toFixed(2)) !== amount) {
    throw new ReviewBlock('Verify the approved USD invoice amount.');
  }
  if (files.length !== 1 || file.type !== 'file' || !file.file?.url || !/\.pdf$/i.test(file.name)) {
    throw new ReviewBlock('Attach the single original invoice PDF to the approved ticket.');
  }
  if (config.excludedReferences.includes(reference) || config.excludedSources.includes(sourceKey)) {
    throw new ReviewBlock('This reference or original email already belongs to a submitted request. Reconcile it before proceeding.');
  }
  if (config.excludedCharges?.some((charge) => charge.original === original && charge.invoiceDate === invoiceDate && charge.amount === amount)) {
    throw new ReviewBlock('This charge already belongs to a submitted request. Reconcile it before proceeding.');
  }
  if (config.w9AndContractFiscalYear !== currentFiscalYear(now)) {
    throw new ReviewBlock('Verify the current fiscal-year W-9 and contract with Finance.');
  }
  return { payee, address, billEmail, requester, sourceEmail, sourceKey, original, invoiceDate, reference, amount, file: file.file.url, fileName: file.name };
}
