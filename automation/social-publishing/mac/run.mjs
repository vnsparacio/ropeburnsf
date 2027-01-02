import { execFile } from 'node:child_process';
import { readFile, writeFile, mkdir, stat, rename } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { Dispatcher } from './dispatch.mjs';
import { Facebook } from './facebook.mjs';
import { Journal } from './journal.mjs';
import { Notion, contentReady, originalImage } from './notion.mjs';
import { GROUPS, SOURCE, TEST_PAGE, actionable, groupPermalink, isTest, sameId, validateConfig } from './policy.mjs';

const exec = promisify(execFile);
const [state, command = 'run', ...args] = process.argv.slice(2);
if (!state?.startsWith('/')) throw new Error('Provide the absolute private runner directory.');
process.umask(0o077);
const settingsPath = join(state, 'settings.json');
const log = event => console.log(new Date().toISOString(), event);

async function config() {
  const info = await stat(settingsPath);
  if ((info.mode & 0o077) !== 0 || info.uid !== process.getuid()) throw new Error('Runner settings must be private and owned by this Mac user.');
  return validateConfig(JSON.parse(await readFile(settingsPath, 'utf8')));
}

async function keychainToken() {
  try {
    const answer = await exec('/usr/bin/security', [
      'find-generic-password', '-s', 'org.ropeburnsf.facebook-runner.notion', '-a', 'ropeburn-social-posts', '-w',
    ], { timeout: 10_000 });
    const token = answer.stdout.trim();
    if (!token) throw new Error();
    return token;
  } catch {
    throw new Error('The dedicated Notion integration token is unavailable in the login Keychain.');
  }
}

async function openBrowser() {
  const { chromium } = await import('playwright-core');
  return chromium.launchPersistentContext(join(state, 'chrome'), {
    channel: 'chrome', headless: false, locale: 'en-US', timezoneId: 'America/Los_Angeles',
    acceptDownloads: false, viewport: null, chromiumSandbox: true,
    ignoreDefaultArgs: [
      '--password-store=basic', '--use-mock-keychain', '--unsafely-disable-devtools-self-xss-warnings',
    ],
  });
}

async function notify(message) {
  await exec('/usr/bin/osascript', [
    '-e', 'on run argv',
    '-e', 'display notification (item 1 of argv) with title "Rope Burn Facebook delivery"',
    '-e', 'end run', message,
  ], { timeout: 10_000 });
}

async function run(journal) {
  let stop = false;
  let context;
  const stopController = new AbortController();
  const shutdown = () => { stop = true; stopController.abort(); };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  let loggedMode;
  let dispatcher;
  if (journal.recover(Date.now())) log('Interrupted Facebook attempts require reconciliation.');
  const safeConfig = async () => {
    if (stop) return { publishEnabled: false };
    try { return await config(); }
    catch { return { publishEnabled: false }; }
  };
  const browser = method => async (...params) => {
    if (!context) {
      context = await openBrowser();
      context.once('close', () => { context = null; });
    }
    return new Facebook(context)[method](...params);
  };
  try {
    while (!stop) {
      try {
        const current = await config();
        if (current.publishEnabled !== loggedMode) {
          log(current.publishEnabled ? 'Approved Facebook delivery polling is enabled.' :
            'Facebook delivery is disabled. Waiting for approved configuration.');
          loggedMode = current.publishEnabled;
        }
        if (current.publishEnabled) {
          if (!dispatcher) {
            const notion = new Notion(await keychainToken());
            dispatcher = new Dispatcher({
              journal, notion, image: originalImage, config: safeConfig, notify, log,
              browser: {
                prepare: browser('prepare'),
                verifyPermalink: browser('verifyPermalink'),
                findPublished: browser('findPublished'),
                prepareFeature: browser('prepareFeature'),
              },
            });
          }
          await dispatcher.tick();
          journal.clearAlert('runner-connection');
        } else {
          dispatcher = null;
          await context?.close().catch(() => {});
        }
      } catch (error) {
        if (journal.alertOnce('runner-connection', Date.now())) {
          const detail = error.message?.startsWith('Notion ') || error.message?.startsWith('The dedicated Notion')
            ? error.message : 'Facebook runner configuration or connection failed. Check settings and access.';
          log(detail);
          await notify(detail).catch(() => {});
        }
        dispatcher = null;
      }
      await sleep(90_000, undefined, { signal: stopController.signal }).catch(() => {});
    }
  } finally {
    await context?.close().catch(() => {});
  }
}

async function preview(fixturePath) {
  if ((await config()).publishEnabled) throw new Error('Preview requires the production switch to be off.');
  let row;
  let image;
  if (fixturePath) {
    const fixture = JSON.parse(await readFile(fixturePath, 'utf8'));
    if (!sameId(fixture.id, TEST_PAGE) || !sameId(fixture.source, SOURCE) || fixture.test !== true ||
        typeof fixture.caption !== 'string' || !fixture.caption.startsWith('DRAFT TEST ONLY') ||
        fixture.name !== 'rope-burn-draft-test.png') throw new Error('Preview fixture must be the existing Notion test row.');
    row = fixture;
    const buffer = Buffer.from(fixture.imageBase64, 'base64');
    if (!buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
        buffer.length > 25 * 1024 * 1024) throw new Error('Preview fixture must contain PNG bytes.');
    image = { name: fixture.name, mimeType: 'image/png', buffer };
  } else {
    row = await new Notion(await keychainToken()).page(TEST_PAGE);
    if (!isTest(row) || !contentReady(row)) throw new Error('The existing Notion test record is not usable.');
    image = await originalImage(row.file);
  }
  const context = await openBrowser();
  const result = [];
  try {
    const browser = new Facebook(context);
    const identityPage = await context.newPage();
    try {
      console.log(JSON.stringify({ previewProfile: await browser.identity(identityPage) }));
    } finally {
      await identityPage.close();
    }
    for (const group of GROUPS) {
      try {
        const composer = await browser.prepare(group, row.caption, image);
        try {
          const nativeControls = await composer.inspectNativeControls().catch(() => null);
          result.push({ group: group.name, ready: true, nativeScheduling: composer.nativeScheduling, nativeControls });
        } finally {
          await composer.close();
        }
      } catch (error) {
        result.push({ group: group.name, ready: false, detail: actionable[error.code] ?? actionable.composer });
      }
    }
  } finally {
    await context.close();
  }
  console.log(JSON.stringify(result, null, 2));
  if (result.some(group => !group.ready)) process.exitCode = 1;
}

async function beginSignIn() {
  if ((await config()).publishEnabled) throw new Error('Pause publishing before opening the profile for sign-in.');
  const context = await openBrowser();
  const page = context.pages()[0] ?? await context.newPage();
  const closed = new Promise(resolve => context.once('close', resolve));
  const cleanup = () => context.close().catch(() => {});
  process.once('SIGINT', cleanup);
  process.once('SIGTERM', cleanup);
  page.once('close', cleanup);
  await page.goto('https://www.facebook.com/', { waitUntil: 'domcontentloaded' });
  log('Sign in using the dedicated Chrome window, then close that window.');
  await closed;
}

await mkdir(state, { recursive: true, mode: 0o700 });
if (command === 'preview') {
  await preview(args[0]);
} else if (command === 'check-notion') {
  const notion = new Notion(await keychainToken());
  const row = await notion.page(TEST_PAGE);
  if (!isTest(row) || !contentReady(row)) throw new Error('The protected Notion test record is not usable.');
  if (!Object.values(row.delivery).every(destination => destination.statusId && destination.linkId)) {
    throw new Error('The integration could not read all five status and link properties.');
  }
  const graphic = await originalImage(row.file);
  // Exercise the query permission without changing any rows or querying historical announcements.
  for await (const unused of notion.pages(new Date().toISOString())) break;
  console.log(JSON.stringify({ source: SOURCE, protectedTestRow: row.id, bytes: graphic.buffer.length, mimeType: graphic.mimeType }));
} else if (command === 'sign-in') {
  await beginSignIn();
} else if (command === 'pause') {
  const settings = JSON.parse(await readFile(settingsPath, 'utf8'));
  const next = `${settingsPath}.pause-${process.pid}`;
  await writeFile(next, JSON.stringify({ ...settings, publishEnabled: false }, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  await rename(next, settingsPath);
  log('Publishing switch is off.');
} else if (command === 'run' || command === 'status' || command === 'reconcile') {
  const lock = createServer(socket => socket.destroy());
  if (command === 'run') {
    await new Promise((resolve, reject) => {
      lock.once('error', reject);
      lock.listen(49371, '127.0.0.1', resolve);
    });
  }
  const journal = new Journal(join(state, 'delivery.sqlite'));
  try {
    if (command === 'run') await run(journal);
    if (command === 'status') console.log(JSON.stringify(journal.list(), null, 2));
    if (command === 'reconcile') {
      const [page, destination, outcome, value] = args;
      const group = GROUPS.find(candidate => candidate.key === destination);
      const link = group && value ? groupPermalink(value, group) : null;
      if (!/^[0-9a-f-]{36}$/i.test(page ?? '') || sameId(page, TEST_PAGE) ||
          !group && destination !== 'rope-burn-feature') throw new Error('Provide the Notion row and an approved destination key.');
      const result = outcome === 'published' && link ? { state: 'published', status: 'Published', link } :
        outcome === 'scheduled' && group ? { state: 'scheduled', status: 'Scheduled', link } :
        outcome === 'pending' && group ? { state: 'pending', status: 'Pending approval', link } :
        outcome === 'pinned' && destination === 'rope-burn-feature' ? { state: 'pinned', status: 'Pinned' } :
        outcome === 'skipped' ? { state: 'skipped', status: 'Skipped' } : null;
      if (!result || !journal.resolve(page, destination, result, Date.now())) {
        throw new Error('No unresolved attempt matched the supplied, independently verified outcome.');
      }
      log('Reconciled the recorded attempt. Notion sync resumes when publishing is enabled.');
    }
  } finally {
    journal.close();
    if (lock.listening) lock.close();
  }
} else {
  throw new Error('Expected run, status, preview, check-notion, sign-in, pause, or reconcile.');
}
