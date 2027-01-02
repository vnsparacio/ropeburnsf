import { createHash } from 'node:crypto';
import { DeliveryError } from './dispatch.mjs';
import { canonicalName, facebook, groupPermalink, groupUrl, profileKey } from './policy.mjs';

const editorSelector = '[contenteditable="true"][role="textbox"]';
const photoNames = /^(Photo\/video|Photo\/Video|Add photo\/video)$/i;
const writeNames = /^(Write something[.…]*|Create (a )?(public )?post)$/i;
const normalize = text => text.replace(/\r\n/g, '\n').replace(/\u00a0/g, ' ').replace(/\n+$/, '');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function exactlyOne(locator, code = 'composer') {
  const shown = locator.filter({ visible: true });
  if (await shown.count() !== 1) throw new DeliveryError(code);
  return shown;
}

async function eventually(operation, timeout = 15_000) {
  const until = Date.now() + timeout;
  do {
    const result = await operation();
    if (result) return result;
    await pause(500);
  } while (Date.now() < until);
  return null;
}

async function groupIdentity(page, group) {
  const url = new URL(page.url());
  if (url.origin !== facebook || !url.pathname.startsWith(`/groups/${group.path}/`) &&
      url.pathname !== `/groups/${group.path}`) throw new DeliveryError('permission');
  const heading = page.getByRole('heading', { level: 1 }).filter({ visible: true });
  const loaded = await heading.count() === 1 ? canonicalName(await heading.innerText()) : '';
  if (![group.name, group.heading].filter(Boolean).some(name => canonicalName(name) === loaded)) {
    throw new DeliveryError('permission');
  }
  const canonical = await page.locator('link[rel="canonical"]').first().getAttribute('href', { timeout: 1000 }).catch(() => null);
  const match = canonical?.match(/^https:\/\/www\.facebook\.com\/groups\/(\d+)\/?$/);
  return { ...group, canonicalId: match?.[1] };
}

async function visibleMatches(page, caption, group, constraints = {}) {
  const handle = page.locator('[role="article"], [data-pagelet^="FeedUnit"]');
  const cards = await handle.evaluateAll((nodes, expected) => nodes.flatMap(node => {
    const visible = node.getBoundingClientRect().width > 0 && node.getBoundingClientRect().height > 0;
    const normalize = value => value.replace(/\r\n/g, '\n').replace(/\u00a0/g, ' ').replace(/\n+$/, '');
    if (!visible) return [];
    const explicit = [...node.querySelectorAll('[data-ad-preview="message"], [data-ad-comet-preview="message"], [dir="auto"]')];
    if (!explicit.some(part => normalize(part.innerText ?? '') === expected)) return [];
    if (!node.querySelector('img[src*="scontent"], img[src*="fbcdn"], a[href*="/photo"]')) return [];
    const links = [...node.querySelectorAll('a[href]')].map(link => link.href);
    const timestamps = [...node.querySelectorAll('time[datetime], [data-utime]')].map(time =>
      time.getAttribute('datetime') ?? Number(time.getAttribute('data-utime')) * 1000);
    return [{ links, timestamps }];
  }), normalize(caption));
  const verified = cards.filter(card =>
    (!constraints.author || card.links.some(link => profileKey(link) === constraints.author)) &&
    (!constraints.since || card.timestamps.some(value =>
      (typeof value === 'number' ? value : Date.parse(value)) >= constraints.since)));
  const links = [...new Set(verified.flatMap(card => card.links.map(link => groupPermalink(link, group))).filter(Boolean))];
  return { found: cards.length > 0, links };
}

function pacificFields(iso) {
  return Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso)).map(({ type, value }) => [type, value]));
}

async function inspectSchedule(page, dueAt) {
  const open = page.getByRole('button', { name: 'Schedule post', exact: true }).filter({ visible: true });
  if (await open.count() !== 1 || !(await open.isEnabled())) return null;
  await open.click();
  const schedule = page.getByRole('dialog').filter({
    visible: true,
    has: page.getByRole('heading', { name: /^Schedule post$/i }),
  });
  const dialogs = await schedule.all();
  if (dialogs.length !== 1) return null;
  const [panel] = dialogs;
  const date = panel.locator('input[type="date"]').filter({ visible: true });
  const time = panel.locator('input[type="time"]').filter({ visible: true });
  // Require a timezone read-back. A locale, group timezone guess or system clock is insufficient.
  const zone = panel.getByText(/Pacific (Time|Standard Time|Daylight Time)|America\/Los_Angeles|\bP[SD]T\b/i).filter({ visible: true });
  if (await date.count() !== 1 || await time.count() !== 1 || await zone.count() === 0) return null;
  const terms = pacificFields(dueAt);
  const localDate = `${terms.year}-${terms.month}-${terms.day}`;
  const localTime = `${terms.hour}:${terms.minute}`;
  await date.fill(localDate);
  await time.fill(localTime);
  const submit = panel.getByRole('button', { name: 'Schedule', exact: true }).filter({ visible: true });
  if (await submit.count() !== 1 || !(await submit.isEnabled()) ||
      await date.inputValue() !== localDate || await time.inputValue() !== localTime) return null;
  return { submit, date, time, localDate, localTime, zone };
}

const receipt = (page, re) => page.locator('[role="alert"], [role="status"], [role="dialog"]')
  .filter({ visible: true }).filter({ hasText: re });

export class Facebook {
  constructor(context) { this.context = context; }

  async identity(page, expected) {
    await page.goto(`${facebook}/me`, { waitUntil: 'domcontentloaded' });
    const actual = await eventually(() => profileKey(page.url()), 6000);
    if (!actual || (expected && profileKey(expected) !== actual)) throw new DeliveryError('authentication');
    return actual;
  }

  async prepare(destination, caption, image, expectedProfile) {
    const page = await this.context.newPage();
    page.setDefaultTimeout(8000);
    try {
      const author = await this.identity(page, expectedProfile);
      await page.goto(groupUrl(destination), { waitUntil: 'domcontentloaded' });
      if (/\/(login|checkpoint)(\/|\?|$)/i.test(page.url())) throw new DeliveryError('authentication');
      await page.getByRole('heading', { level: 1 }).first().waitFor();
      const group = await groupIdentity(page, destination);
      if (await page.getByText(/^Your (posting|participation) (is restricted|has been suspended)/i).count()) {
        throw new DeliveryError('permission');
      }
      const previous = await visibleMatches(page, caption, group);
      if (previous.found) throw new DeliveryError('prior');
      const start = await exactlyOne(page.getByRole('button', { name: writeNames }), 'permission');
      if (!(await start.isEnabled())) throw new DeliveryError('permission');
      await start.click();
      const dialog = await exactlyOne(page.getByRole('dialog').filter({ has: page.locator(editorSelector) }));
      const editor = await exactlyOne(dialog.locator(editorSelector));
      const anonymous = dialog.getByRole('switch', { name: 'Post anonymously', exact: true });
      if (await anonymous.count() && await anonymous.getAttribute('aria-checked') === 'true') {
        throw new DeliveryError('permission');
      }
      const authorLinks = await dialog.getByRole('link', { name: /'s Timeline/i }).evaluateAll(links => links.map(link => link.href));
      if (authorLinks.length !== 1 || profileKey(authorLinks[0]) !== author) throw new DeliveryError('authentication');
      if ((await editor.innerText()).trim()) throw new DeliveryError('composer');
      await editor.fill(caption);
      const matches = async () => normalize(await editor.innerText()) === normalize(caption);
      if (!(await matches())) throw new DeliveryError('composer');
      const photo = await exactlyOne(dialog.getByRole('button', { name: photoNames }));
      await page.evaluate(() => {
        window.__ropeBurnSelectedPhoto = null;
        window.addEventListener('change', async event => {
          if (!(event.target instanceof HTMLInputElement) || event.target.type !== 'file') return;
          const [file] = event.target.files ?? [];
          if (!file || event.target.files.length !== 1) return;
          const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
          const hash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
          window.__ropeBurnSelectedPhoto = { name: file.name, size: file.size, type: file.type, hash };
        }, { capture: true });
      });
      const fileEvent = page.waitForEvent('filechooser', { timeout: 3000 }).catch(() => null);
      await photo.click();
      let picker = await fileEvent;
      if (!picker) {
        const area = await exactlyOne(dialog.getByText(/^Add photos\/videos$/i));
        const secondEvent = page.waitForEvent('filechooser', { timeout: 7000 }).catch(() => null);
        await area.click();
        picker = await secondEvent;
      }
      if (!picker) throw new DeliveryError('composer');
      await picker.setFiles(image);
      const expectedHash = createHash('sha256').update(image.buffer).digest('hex');
      const originalSelected = await eventually(async () => {
        const selected = await page.evaluate(() => window.__ropeBurnSelectedPhoto);
        return selected?.name === image.name && selected?.type === image.mimeType &&
          selected?.size === image.buffer.length && selected?.hash === expectedHash;
      }, 5000);
      if (!originalSelected) throw new DeliveryError('composer');
      const ready = async () => {
        const loaded = await dialog.locator('img').evaluateAll(images => images.some(img =>
          img.complete && img.naturalWidth > 0 && /^(blob:|data:image)|scontent|fbcdn/i.test(img.currentSrc || img.src) &&
          (/(blob:|data:image)/i.test(img.currentSrc || img.src) || img.naturalWidth >= 250) &&
          img.getBoundingClientRect().width >= 90 && img.getBoundingClientRect().height >= 60));
        const error = await dialog.getByText(/cannot be uploaded|can.t be uploaded|couldn.t upload|upload failed/i).filter({ visible: true }).count();
        return loaded && !error && await matches();
      };
      if (!(await eventually(ready))) throw new DeliveryError('composer');
      const post = await exactlyOne(dialog.getByRole('button', { name: 'Post', exact: true }));
      if (!(await post.isEnabled())) throw new DeliveryError('permission');
      const native = dialog.getByRole('button', { name: 'Schedule post', exact: true }).filter({ visible: true });
      let schedule = null;
      return {
        group,
        canPost: true,
        nativeScheduling: await native.count() === 1 && await native.isEnabled(),
        inspectNativeControls: async () => {
          if (await native.count() !== 1 || !(await native.isEnabled())) return null;
          await native.click();
          const panel = page.getByRole('dialog').filter({ visible: true }).filter({
            has: page.getByRole('heading', { name: /^Schedule post$/i }),
          });
          if (await panel.count() !== 1) return null;
          return panel.evaluate(dialog => ({
            fields: [...dialog.querySelectorAll('input, select, [role="combobox"]')].filter(element =>
              element.getBoundingClientRect().width && element.getBoundingClientRect().height).map(element => ({
              type: element.getAttribute('type'), role: element.getAttribute('role'),
              name: element.getAttribute('aria-label'), placeholder: element.getAttribute('placeholder'),
            })),
            timeZone: (dialog.innerText.match(/Pacific (?:Time|Standard Time|Daylight Time)|America\/Los_Angeles|\bP[SD]T\b|\bUTC[+-]\d{1,2}(?::\d{2})?\b/gi) ?? []).slice(0, 4),
          }));
        },
        prepareSchedule: async dueAt => {
          schedule = await inspectSchedule(page, dueAt).catch(() => null);
          return Boolean(schedule);
        },
        commit: async (mode, authorize) => {
          if (mode === 'schedule') {
            if (!schedule || await schedule.date.inputValue() !== schedule.localDate ||
                await schedule.time.inputValue() !== schedule.localTime || !(await schedule.zone.count())) return null;
            if (!(await authorize())) return null;
            await schedule.submit.click({ timeout: 3000 });
            const confirmed = await eventually(async () => {
              const notice = receipt(page, /(?:your post (?:was|is|has been) scheduled|post successfully scheduled)/i);
              return await notice.count() > 0;
            });
            return confirmed ? { state: 'scheduled' } : null;
          }
          if (!(await ready()) || !(await post.isEnabled())) return null;
          if (!(await authorize())) return null;
          await post.click({ timeout: 3000 });
          return eventually(async () => {
            const pending = receipt(page, /(?:your post (?:was|has been) submitted for (?:review|approval)|your post is pending (?:admin |moderator )?approval)/i);
            if (await pending.count()) return { state: 'pending' };
            const seen = await visibleMatches(page, caption, group, { author });
            if (seen.links.length === 1 && !(await dialog.isVisible())) return { state: 'published', link: seen.links[0] };
            return null;
          });
        },
        close: () => page.close(),
      };
    } catch (error) {
      await page.close().catch(() => {});
      throw error;
    }
  }

  async verifyPermalink(group, value, caption, profile) {
    const page = await this.context.newPage();
    try {
      const author = await this.identity(page, profile);
      await page.goto(groupUrl(group), { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { level: 1 }).first().waitFor();
      const identity = await groupIdentity(page, group);
      const link = groupPermalink(value, identity);
      if (!link) return null;
      await page.goto(link, { waitUntil: 'domcontentloaded' });
      if (groupPermalink(page.url(), identity) !== link) return null;
      const result = await eventually(async () => {
        const match = await visibleMatches(page, caption, identity, { author });
        return match.links.includes(link);
      }, 7000);
      return result ? link : null;
    } finally {
      await page.close().catch(() => {});
    }
  }

  async findPublished(group, caption, profile, since) {
    const page = await this.context.newPage();
    try {
      const author = await this.identity(page, profile);
      await page.goto(groupUrl(group), { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { level: 1 }).first().waitFor();
      const identity = await groupIdentity(page, group);
      const matches = await visibleMatches(page, caption, identity, { author, since });
      return matches.links.length === 1 ? matches.links[0] : null;
    } finally {
      await page.close().catch(() => {});
    }
  }

  async prepareFeature(url, caption, expectedProfile) {
    const ropeBurn = { path: '2100224983639778', name: 'Rope Burn' };
    const verified = await this.verifyPermalink(ropeBurn, url, caption, expectedProfile);
    if (!verified) throw new DeliveryError('prior');
    const page = await this.context.newPage();
    try {
      await page.goto(verified, { waitUntil: 'domcontentloaded' });
      if (groupPermalink(page.url(), ropeBurn) !== verified) throw new DeliveryError('composer');
      const post = await exactlyOne(page.getByRole('article').filter({ hasText: caption }));
      const menu = await exactlyOne(post.getByRole('button', { name: /^(Actions for this post|More options|Post options)$/i }));
      await menu.click();
      const pin = await exactlyOne(page.getByRole('menuitem', { name: /^(Pin to Featured|Pin to featured section|Feature this post)$/i }));
      return {
        commit: async authorize => {
          if (!(await authorize())) return false;
          await pin.click();
          const notice = receipt(page, /(?:your post (?:was|is|has been) pinned to Featured|post successfully pinned to Featured)/i);
          if (!(await eventually(async () => await notice.count() > 0, 8000))) return false;
          await page.goto(groupUrl(ropeBurn), { waitUntil: 'domcontentloaded' });
          const featured = page.getByRole('link', { name: 'Featured', exact: true });
          if (await featured.count() !== 1) return false;
          await featured.click();
          return Boolean(await eventually(async () => {
            const seen = await visibleMatches(page, caption, ropeBurn);
            return seen.links.includes(verified);
          }, 8000));
        },
        close: () => page.close(),
      };
    } catch (error) {
      await page.close().catch(() => {});
      throw error;
    }
  }
}
