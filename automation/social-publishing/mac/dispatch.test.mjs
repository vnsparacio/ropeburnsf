import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DeliveryError, Dispatcher } from './dispatch.mjs';
import { Journal } from './journal.mjs';
import { Notion, readPage, inputFingerprint } from './notion.mjs';
import { GROUPS, SOURCE, TEST_PAGE, eligible, timingFor, validateConfig } from './policy.mjs';

const creator = '844f0901-5b6f-8179-8824-f8eb3e8ac4ab';
const pageId = '844f0902-5b6f-8179-8824-f8eb3e8ac4ab';
const instant = Date.parse('2027-01-02T20:00:00Z');
const config = () => ({
  publishEnabled: true,
  authorization: {
    approvalReference: 'Synthetic approval for tests',
    approvedAt: '2027-01-02T19:00:00Z',
    cutover: '2027-01-02T19:00:00Z',
    creatorIds: [creator],
    facebookProfileUrl: 'https://www.facebook.com/example.operator/',
    destinations: GROUPS.map(group => group.key),
    featureRopeBurn: false,
  },
});

function fixture(overrides) {
  return {
    id: pageId, source: SOURCE, creator, createdAt: '2027-01-02T19:59:34Z',
    publishAt: '2027-01-02T19:59:00Z', review: 'Submitted', test: false,
    title: 'Synthetic announcement', caption: 'First line\nhttps://example.com/second-line',
    mediaIdentity: 'https://test.notion.so/original.png', file: { name: 'original.png' },
    delivery: Object.fromEntries(GROUPS.map(group => [group.key, {}])), ...overrides,
  };
}

function harness(testContext, options = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'ropeburn-fb-test-'));
  const path = join(directory, 'delivery.sqlite');
  let journal = new Journal(path);
  testContext.after(() => { journal.close(); rmSync(directory, { recursive: true, force: true }); });
  let row = fixture(options.row);
  let liveConfig = config();
  let now = instant;
  const posts = [];
  const writes = [];
  const alerts = [];
  const reads = [];
  const prepared = [];
  const notion = {
    async page(id) {
      assert.equal(id, row.id);
      reads.push(id);
      return structuredClone(row);
    },
    async *pages() { yield structuredClone(row); },
    async writeOutcome(_, destination, status, link) {
      if (options.writeFailure) throw new Error('Simulated Notion failure');
      writes.push({ destination, status, link });
      row.delivery[destination] = { status, link };
    },
  };
  const browser = {
    async prepare(group, caption) {
      assert.equal(caption, row.caption);
      prepared.push(group.key);
      if (options.prepareError) throw new DeliveryError(options.prepareError);
      if (options.changeOnPrepare) options.changeOnPrepare(row, liveConfig);
      return {
        group,
        prepareSchedule: async () => options.canSchedule?.includes(group.key),
        commit: async (action, authorize) => {
          if (!(await authorize())) return null;
          posts.push({ group: group.key, action });
          if (options.onCommit) return options.onCommit(group, action);
          return action === 'schedule' ? { state: 'scheduled' } :
            { state: 'published', link: `https://www.facebook.com/groups/${group.path}/posts/551/` };
        },
        close: async () => {},
      };
    },
    verifyPermalink: async () => null,
    findPublished: async group => group.key === 'rope-burn' ? options.discoveredLink ?? null : null,
  };
  const make = () => new Dispatcher({
    journal, notion, browser, image: async () => ({ buffer: Buffer.from('synthetic') }),
    config: async () => liveConfig, notify: async message => alerts.push(message), now: () => now,
  });
  let dispatcher = make();
  return {
    get journal() { return journal; }, get row() { return row; },
    posts, writes, alerts, reads, prepared, run: () => dispatcher.tick(),
    setConfig: value => { liveConfig = value; },
    setNow: value => { now = value; },
    restart: () => {
      journal.close();
      journal = new Journal(path);
      journal.recover(now);
      dispatcher = make();
    },
  };
}

test('repeat polls and restarts never submit a confirmed destination again', async t => {
  const h = harness(t);
  await h.run();
  h.restart();
  await h.run();
  assert.deepEqual(h.posts.map(entry => entry.group), GROUPS.map(group => group.key));
  assert.equal(h.writes.length, 5);
  assert(h.journal.list().every(entry => entry.state === 'published' && !entry.dirty));
});

test('partial delivery records published, pending and ambiguous results by destination', async t => {
  const h = harness(t, { onCommit: group => {
    if (group.key === 'rope-burn') return { state: 'published', link: 'https://www.facebook.com/groups/2100224983639778/posts/551/' };
    if (group.key === 'races-bar') return { state: 'pending' };
    if (group.key === 'sfldg') throw new Error('Connection broke during click');
    return null;
  } });
  await h.run();
  h.restart();
  await h.run();
  assert.equal(h.posts.length, 5);
  assert.equal(h.journal.get(pageId, 'rope-burn').state, 'published');
  assert.equal(h.journal.get(pageId, 'races-bar').state, 'pending');
  assert.equal(h.journal.get(pageId, 'sfldg').state, 'unknown');
  assert.equal(h.alerts.length, 3);
});

test('a process interrupted after committing its intent is recovered as ambiguous', async t => {
  const h = harness(t);
  assert(h.journal.begin(pageId, 'rope-burn', inputFingerprint(h.row), instant));
  assert(!h.journal.begin(pageId, 'rope-burn', inputFingerprint(h.row), instant));
  h.restart();
  await h.run();
  assert(!h.posts.some(entry => entry.group === 'rope-burn'));
  assert.equal(h.journal.get(pageId, 'rope-burn').status, 'Needs attention');
});

test('preflight authentication expiry alerts once and safely resumes after sign-in', async t => {
  const options = { prepareError: 'authentication' };
  const h = harness(t, options);
  await h.run();
  h.restart();
  h.setNow(instant + 11 * 60_000);
  await h.run();
  assert.equal(h.posts.length, 0);
  assert.equal(h.alerts.length, 1);
  delete options.prepareError;
  h.setNow(instant + 22 * 60_000);
  await h.run();
  assert.equal(h.posts.length, 5);
  assert.equal(h.journal.list().filter(row => row.state === 'published').length, 5);
});

test('failed Notion writes are replayed after restart without replaying Facebook', async t => {
  const options = { writeFailure: true };
  const h = harness(t, options);
  await h.run();
  assert.equal(h.posts.length, 5);
  assert.equal(h.writes.length, 0);
  assert.equal(h.journal.pendingWrites().length, 5);
  h.restart();
  options.writeFailure = false;
  await h.run();
  assert.equal(h.posts.length, 5);
  assert.equal(h.writes.length, 5);
  assert.equal(h.journal.pendingWrites().length, 0);
});

test('a verified moderator-approved permalink resolves the pending outcome without another post', async t => {
  const options = { onCommit: () => ({ state: 'pending' }) };
  const h = harness(t, options);
  await h.run();
  assert.equal(h.journal.get(pageId, 'rope-burn').status, 'Pending approval');
  options.discoveredLink = 'https://www.facebook.com/groups/2100224983639778/posts/551/';
  await h.run();
  assert.equal(h.journal.get(pageId, 'rope-burn').status, 'Published');
  assert.equal(h.posts.length, 5);
});

test('test markers, unapproved submitters and pre-cutover rows are excluded', async t => {
  for (const row of [
    { test: true }, { id: TEST_PAGE }, { caption: 'DRAFT TEST ONLY' },
    { title: 'TEST ONLY — another test' }, { creator: pageId }, { review: 'Needs edits' },
    { createdAt: '2027-01-02T18:59:00Z' }, { test: undefined },
  ]) {
    const h = harness(t, { row });
    await h.run();
    assert.equal(h.prepared.length, 0);
    assert.equal(h.writes.length, 0);
  }
});

test('kill switch stops the cycle and a change during browser preflight stops the click', async t => {
  const disabled = harness(t);
  disabled.setConfig({ publishEnabled: false });
  await disabled.run();
  assert.equal(disabled.prepared.length, 0);
  const h = harness(t, { changeOnPrepare: (_, settings) => { settings.publishEnabled = false; } });
  await h.run();
  assert.equal(h.prepared.length, 1);
  assert.equal(h.posts.length, 0);
  assert.equal(h.journal.list().length, 0);
});

test('caption edits stop the click', async t => {
  const h = harness(t, { changeOnPrepare: row => { row.caption += '\nChanged'; } });
  await h.run();
  assert.equal(h.posts.length, 0);
});

test('a newly recorded manual delivery stops the click for that destination', async t => {
  const h = harness(t, { changeOnPrepare: row => {
    row.delivery['rope-burn'] = { status: 'Published', link: 'https://www.facebook.com/groups/2100224983639778/posts/501/' };
  } });
  await h.run();
  assert(!h.posts.some(entry => entry.group === 'rope-burn'));
  assert.equal(h.posts.length, 4);
});

test('future work schedules eligible groups and sends the rest at the Pacific target', async t => {
  const createdAt = '2027-01-02T22:00:00Z';
  const publishAt = '2027-01-03T17:30:00Z';
  const h = harness(t, { row: { createdAt, publishAt }, canSchedule: ['rope-burn'] });
  h.setNow(Date.parse(createdAt) + 60_000);
  await h.run();
  assert.deepEqual(h.posts, [{ group: 'rope-burn', action: 'schedule' }]);
  h.setNow(Date.parse(publishAt) + 60_000);
  await h.run();
  assert.equal(h.posts.length, 5);
  assert(h.posts.slice(1).every(item => item.action === 'post'));
});

test('native schedule confirmation never marks a post published and an overdue row is held', async t => {
  const h = harness(t, { row: { createdAt: '2027-01-02T22:00:00Z', publishAt: '2027-01-03T17:30:00Z' } });
  h.setNow(Date.parse('2027-01-03T18:00:00Z'));
  await h.run();
  assert.equal(h.posts.length, 0);
  assert(h.journal.list().every(entry => entry.detail === 'late'));
});

test('future, incomplete, or unauthorized records never qualify through a missing approval field', () => {
  assert.throws(() => validateConfig({ ...config(), authorization: { ...config().authorization, approvalReference: '' } }));
  assert.equal(validateConfig({ publishEnabled: false }).publishEnabled, false);
  assert.equal(eligible(fixture(), config().authorization), true);
  assert.equal(timingFor(fixture({ publishAt: '2027-01-02' })), null);
});

test('Notion parsing preserves caption text and changes in original upload identity', () => {
  const page = {
    id: pageId, created_by: { id: creator }, parent: { data_source_id: SOURCE }, properties: {
      Caption: { rich_text: [
        { type: 'text', plain_text: 'First line\n' },
        { type: 'text', plain_text: 'https://example.com/', href: 'https://example.com/' },
      ] },
      Graphic: { files: [{ type: 'file', name: 'original.png', file: { url: 'https://test.notion.so/asset.png?one=1' } }] },
      'Race’s Bar': { id: 'status', select: { name: 'Draft' } },
      "Race's Bar link": { id: 'link', url: null },
    },
  };
  const parsed = readPage(page);
  assert.equal(parsed.caption, 'First line\nhttps://example.com/');
  assert.equal(parsed.unsupportedCaptionFormatting, false);
  assert.deepEqual(parsed.delivery['races-bar'], { status: 'Draft', link: null, statusId: 'status', linkId: 'link' });
  page.properties.Graphic.files[0].file.url = 'https://test.notion.so/asset.png?one=2';
  assert.equal(inputFingerprint(readPage(page)), inputFingerprint(parsed));
  page.properties.Graphic.files[0].file.url = 'https://test.notion.so/other.png?one=2';
  assert.notEqual(inputFingerprint(readPage(page)), inputFingerprint(parsed));
});

test('a failed acknowledgement of a Notion failure note does not add the note again', async () => {
  let note;
  let appended = 0;
  const notion = new Notion('synthetic-token', async (url, request) => {
    if (request.method === 'GET') return Response.json({ results: note ? [note] : [] });
    const body = JSON.parse(request.body);
    if (url.includes('/children')) {
      appended++;
      note = {
        id: 'note',
        type: 'paragraph',
        paragraph: { rich_text: [{ plain_text: body.children[0].paragraph.rich_text[0].text.content }] },
      };
      throw new Error('Acknowledgement did not reach the runner');
    }
    if (url.endsWith('/blocks/note')) {
      note.paragraph.rich_text[0].plain_text = body.paragraph.rich_text[0].text.content;
    }
    return Response.json({});
  });
  const row = fixture({ delivery: { 'rope-burn': { statusId: 'status', linkId: 'link' } } });
  await assert.rejects(notion.writeOutcome(row, 'rope-burn', 'Needs attention', null, 'authentication'));
  await notion.writeOutcome(row, 'rope-burn', 'Needs attention', null, 'authentication');
  assert.equal(appended, 1);
  assert.match(note.paragraph.rich_text[0].plain_text, /login expired/);
  await notion.writeOutcome(row, 'rope-burn', 'Published', 'https://www.facebook.com/groups/2100224983639778/posts/551/');
  assert.match(note.paragraph.rich_text[0].plain_text, /Recorded as Published/);
});
