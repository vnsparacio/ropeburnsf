import { createHash } from 'node:crypto';
import { basename } from 'node:path';
import { GROUPS, SOURCE, actionable, canonicalName, sameId } from './policy.mjs';

const version = '2025-09-03';
const maxMedia = 25 * 1024 * 1024;
const plain = values => (values ?? []).map(part => part.plain_text ?? '').join('');
const extendedCaption = part => {
  const annotations = part.annotations ?? {};
  return (part.href && part.href !== part.plain_text) ||
    ['bold', 'italic', 'strikethrough', 'underline', 'code'].some(key => annotations[key]) ||
    (annotations.color && annotations.color !== 'default') || part.type !== 'text';
};
const property = (props, name) => Object.entries(props).find(([key]) => canonicalName(key) === canonicalName(name))?.[1];

export function readPage(page) {
  const props = page.properties ?? {};
  const caption = props.Caption?.rich_text ?? [];
  const files = props.Graphic?.files ?? [];
  const file = files.length === 1 && files[0].type === 'file' ? files[0] : null;
  let mediaIdentity = null;
  try {
    if (file) {
      const url = new URL(file.file.url);
      mediaIdentity = url.origin + url.pathname;
    }
  } catch {
    // Malformed attachment URLs fail preflight.
  }
  return {
    id: page.id,
    source: page.parent?.data_source_id,
    creator: page.created_by?.id,
    createdAt: page.created_time,
    publishAt: props['Publish at']?.date?.start,
    review: props.Review?.status?.name,
    test: props['Test only']?.checkbox,
    title: plain(props.Announcement?.title),
    caption: plain(caption),
    unsupportedCaptionFormatting: caption.some(extendedCaption),
    mediaIdentity,
    file,
    archived: page.archived || page.in_trash,
    delivery: Object.fromEntries(GROUPS.map(group => [group.key, {
      status: property(props, group.name)?.select?.name,
      link: property(props, `${group.name} link`)?.url,
      statusId: property(props, group.name)?.id,
      linkId: property(props, `${group.name} link`)?.id,
    }])),
    featured: props['Rope Burn featured']?.select?.name,
  };
}

export function inputFingerprint(row) {
  return createHash('sha256').update(JSON.stringify([
    row.title, row.caption, row.unsupportedCaptionFormatting, row.mediaIdentity, row.file?.name, row.publishAt,
  ])).digest('hex');
}

export function contentReady(row) {
  return Boolean(row.title.trim() && row.caption.trim() && !row.unsupportedCaptionFormatting &&
    row.mediaIdentity && /\.(?:png|jpe?g)$/i.test(row.file?.name ?? ''));
}

export class Notion {
  constructor(token, request = fetch) {
    this.token = token;
    this.request = request;
  }

  async call(path, method = 'GET', body) {
    const response = await this.request(`https://api.notion.com/v1${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`, 'Notion-Version': version, 'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Notion ${method} failed (HTTP ${response.status}).`);
    return response.json();
  }

  async page(id) {
    const row = readPage(await this.call(`/pages/${id}`));
    if (!sameId(row.source, SOURCE) || row.archived) throw new Error('Page is outside the active Social Posts source.');
    return row;
  }

  async *pages(cutover) {
    let cursor;
    const visited = new Set();
    do {
      if (visited.has(cursor)) throw new Error('Notion returned a repeated pagination cursor.');
      visited.add(cursor);
      const result = await this.call(`/data_sources/${SOURCE}/query`, 'POST', {
        filter: { and: [
          { timestamp: 'created_time', created_time: { on_or_after: cutover } },
          { property: 'Test only', checkbox: { equals: false } },
        ] },
        sorts: [{ timestamp: 'created_time', direction: 'ascending' }],
        page_size: 100,
        ...(cursor ? { start_cursor: cursor } : {}),
      });
      if (!Array.isArray(result.results) || (result.has_more && !result.next_cursor)) {
        throw new Error('Notion returned an incomplete result.');
      }
      for (const page of result.results) {
        if (page.object === 'page' && !page.archived && !page.in_trash) yield readPage(page);
      }
      cursor = result.has_more ? result.next_cursor : null;
    } while (cursor);
  }

  async writeOutcome(row, group, status, link, detail) {
    let properties;
    if (group === 'rope-burn-feature') {
      properties = { 'Rope Burn featured': { select: { name: status } } };
    } else {
      const info = row.delivery[group];
      if (!info?.statusId || !info.linkId) throw new Error('Notion group fields are missing.');
      properties = { [info.statusId]: { select: { name: status } } };
      if (link) properties[info.linkId] = { url: link };
    }
    await this.call(`/pages/${row.id}`, 'PATCH', { properties });
    await this.writeDeliveryNote(row.id, group, status, detail);
  }

  async writeDeliveryNote(page, group, status, detail) {
    const name = group === 'rope-burn-feature' ? 'Rope Burn Featured' : GROUPS.find(item => item.key === group)?.name;
    if (!name) throw new Error('Unknown Facebook destination.');
    const prefix = `Facebook delivery · ${name} · `;
    const message = prefix + (detail ? actionable[detail] ?? actionable.composer : `Recorded as ${status}.`);
    const paragraph = { rich_text: [{ type: 'text', text: { content: message } }] };
    const matches = [];
    let cursor;
    const visited = new Set();
    do {
      if (visited.has(cursor)) throw new Error('Notion repeated a block cursor.');
      visited.add(cursor);
      const query = `?page_size=100${cursor ? `&start_cursor=${encodeURIComponent(cursor)}` : ''}`;
      const result = await this.call(`/blocks/${page}/children${query}`);
      if (!Array.isArray(result.results) || (result.has_more && !result.next_cursor)) {
        throw new Error('Notion returned an incomplete delivery note listing.');
      }
      for (const block of result.results) {
        if (block.type === 'paragraph' && plain(block.paragraph?.rich_text).startsWith(prefix)) matches.push(block);
      }
      cursor = result.has_more ? result.next_cursor : null;
    } while (cursor);
    if (matches.length > 1) throw new Error('Multiple existing Facebook delivery notes need reconciliation.');
    if (matches.length === 1 && plain(matches[0].paragraph.rich_text) !== message) {
      await this.call(`/blocks/${matches[0].id}`, 'PATCH', { paragraph });
    } else if (!matches.length && detail) {
      await this.call(`/blocks/${page}/children`, 'PATCH', {
        children: [{ object: 'block', type: 'paragraph', paragraph }],
      });
    }
  }
}

export async function originalImage(file, request = fetch) {
  const url = new URL(file.file.url);
  if (url.protocol !== 'https:' || url.username || url.password ||
      !/(?:^|\.)(?:amazonaws\.com|notion-static\.com|notion\.so|notionusercontent\.com)$/i.test(url.hostname)) {
    throw new Error('Unexpected Notion file host.');
  }
  const name = basename(file.name);
  const mimeType = /\.png$/i.test(name) ? 'image/png' : 'image/jpeg';
  const response = await request(url, { redirect: 'error', signal: AbortSignal.timeout(30_000) });
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > maxMedia) {
    throw new Error('Original image download failed or exceeded the size limit.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxMedia) throw new Error('Original image exceeded the size limit.');
    chunks.push(chunk);
  }
  const buffer = Buffer.concat(chunks);
  const valid = mimeType === 'image/png'
    ? buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : buffer.length > 4 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
  if (!valid) throw new Error('Original image bytes did not match its extension.');
  return { name, mimeType, buffer };
}
