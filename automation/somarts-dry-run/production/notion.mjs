import { ReviewBlock, SUBMITTING, idKey } from './policy.mjs';

function notesWith(page, note) {
  const parts = (page.properties['Review notes']?.rich_text ?? []).map(({ type, annotations, ...part }) =>
    ({ type, [type]: part[type], annotations }));
  return [...parts, { type: 'text', text: { content: `${parts.length ? '\n\n' : ''}${note}` } }];
}

export function notionClient(token, sourceId) {
  async function request(path, method = 'GET', body) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await fetch(`https://api.notion.com/v1/${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Notion-Version': '2025-09-03', 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (response.ok) return response.json();
      if (response.status !== 429 || attempt === 2) {
        const detail = response.status === 404 ? await response.json().catch(() => null) : null;
        const error = new Error(`Notion request failed (${response.status})`);
        error.unavailableApprover = detail?.code === 'object_not_found' &&
          /^Could not find user with ID:/i.test(detail.message ?? '');
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, Math.min(5, Number(response.headers.get('Retry-After')) || 1) * 1000));
    }
  }

  return {
    page: (id) => request(`pages/${id}`),
    update(page, properties) {
      return request(`pages/${page.id}`, 'PATCH', { properties });
    },
    async startSubmission(page, actor, approvedAt) {
      const properties = {
        Status: { status: { name: SUBMITTING } },
        'Approved on': { date: { start: approvedAt } },
      };
      try {
        return await this.update(page, {
          ...properties,
          'Approved by': { people: [{ object: 'user', id: actor }] },
        });
      } catch (error) {
        if (!error.unavailableApprover) throw error;
        const current = await this.page(page.id);
        if (current.last_edited_time !== page.last_edited_time) {
          throw new ReviewBlock('The approved ticket changed while recording the approver. Review it before continuing.');
        }
        return this.update(current, {
          ...properties,
          'Review notes': { rich_text: notesWith(current, `Verified approval by Notion user ${actor}. The integration could not populate the Approved by People property.`) },
        });
      }
    },
    note(page, status, note, properties = {}) {
      return this.update(page, {
        Status: { status: { name: status } },
        'Review notes': { rich_text: notesWith(page, note) },
        ...properties,
      });
    },
    async checkPriorSubmission(id, invoice) {
      const filter = {
        and: [
          { or: [
            ...['Submitted', 'Paid', 'Submitting', 'Submission unconfirmed'].map((status) =>
              ({ property: 'Status', status: { equals: status } })),
            { property: 'Submitted on', date: { is_not_empty: true } },
            { property: 'Submission evidence', url: { is_not_empty: true } },
            { property: 'Payment confirmed on', date: { is_not_empty: true } },
          ] },
          { or: [
            { property: 'Source email', url: { equals: invoice.sourceEmail } },
            { property: 'SOMArts invoice number', rich_text: { equals: invoice.reference } },
            { property: 'Invoice number', rich_text: { equals: invoice.reference } },
            { property: 'Invoice date', date: { equals: invoice.invoiceDate } },
          ] },
        ],
      };
      const matches = await request(`data_sources/${sourceId}/query`, 'POST', { filter, page_size: 100 });
      if (matches.has_more) throw new ReviewBlock('Reconcile the matching prior invoice records.');
      for (const row of matches.results) {
        if (idKey(row.id) === idKey(id)) continue;
        const p = row.properties;
        const text = (name) => (p[name]?.rich_text ?? []).map((part) => part.plain_text).join('').trim();
        const oldReference = text('SOMArts invoice number') || text('Invoice number') || p['Invoice date']?.date?.start;
        const sameBase = (text('Invoice number') || p['Invoice date']?.date?.start) === (invoice.original || invoice.invoiceDate);
        const sameCharge = sameBase && p['Invoice date']?.date?.start === invoice.invoiceDate && p['Amount due']?.number === invoice.amount;
        if (oldReference === invoice.reference || p['Source email']?.url === invoice.sourceEmail || sameCharge) {
          throw new ReviewBlock('An earlier request has the same reference, source, or invoice details. Reconcile it in Notion before submitting.');
        }
      }
    },
  };
}

export async function readInvoicePdf(invoice) {
  const url = new URL(invoice.file);
  const allowedHost = /^prod-files-secure\.s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com$/.test(url.hostname) ||
    ['file.notion.so', 'files.notion.so'].includes(url.hostname);
  if (url.protocol !== 'https:' || !allowedHost) throw new ReviewBlock('Verify the uploaded original PDF in the private invoice ticket.');
  const response = await fetch(url, { redirect: 'manual' });
  if (!response.ok || Number(response.headers.get('Content-Length')) > 10_000_000) {
    throw new ReviewBlock('The original PDF is unreadable or exceeds the form’s upload limit.');
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > 10_000_000 || new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') {
    throw new ReviewBlock('Verify that the original attachment is a PDF within the form’s upload limit.');
  }
  return bytes;
}
