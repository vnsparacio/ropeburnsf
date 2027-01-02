import { GROUPS, actionable, deliveryWindow, eligible, existingDelivery, groupPermalink, isTest, timingFor } from './policy.mjs';
import { contentReady, inputFingerprint } from './notion.mjs';

const preflightDelay = 10 * 60_000;
const unknown = { state: 'unknown', status: 'Needs attention', detail: 'ambiguous' };
const statuses = {
  published: 'Published', scheduled: 'Scheduled', pending: 'Pending approval', pinned: 'Pinned',
};
const feature = 'rope-burn-feature';

export class DeliveryError extends Error {
  constructor(code) {
    super(actionable[code] ?? code);
    this.code = code;
  }
}

export class Dispatcher {
  constructor({ journal, notion, browser, image, config, notify, log = () => {}, now = Date.now }) {
    Object.assign(this, { journal, notion, browser, image, config, notify, log, now });
    this.defer = new Map();
    this.reconcileAfter = new Map();
  }

  async alert(key, detail) {
    if (!this.journal.alertOnce(key, this.now())) return;
    this.log(detail);
    await this.notify(detail).catch(() => this.log('Local notification failed. Check the runner log.'));
  }

  async block(row, destination, code) {
    const now = this.now();
    this.journal.block(row.id, destination, code, now, now + preflightDelay);
    const key = code === 'authentication' ? 'facebook-sign-in' : `${row.id}/${destination}/${code}`;
    await this.alert(key, `${destination} · Notion ${row.id} · ${actionable[code] ?? actionable.composer}`);
  }

  async flush() {
    for (const entry of this.journal.pendingWrites()) {
      if (!(await this.config()).publishEnabled) return;
      try {
        const row = await this.notion.page(entry.page);
        if (isTest(row) || row.test !== false) continue;
        const current = row.delivery[entry.destination];
        if (entry.destination === feature && row.featured === 'Pinned') {
          this.journal.synced(entry);
          continue;
        }
        if (current && ((entry.link && current.link && current.link !== entry.link) ||
            (existingDelivery(current) && current.status !== entry.status &&
            !(entry.status === 'Published' && ['Scheduled', 'Pending approval'].includes(current.status))))) {
          await this.alert(`${entry.page}/${entry.destination}/notion-conflict`,
            `Notion status conflicts with the Facebook journal for ${entry.destination} · ${entry.page}. Review both records.`);
          continue;
        }
        if (!(await this.config()).publishEnabled) return;
        await this.notion.writeOutcome(row, entry.destination, entry.status, entry.link, entry.detail);
        this.journal.synced(entry);
      } catch {
        await this.alert('notion-writeback', 'Notion write-back is blocked. Facebook outcomes remain recorded locally.');
      }
    }
    if (!this.journal.pendingWrites().length) this.journal.clearAlert('notion-writeback');
  }

  async current(row, group, mode, fingerprint) {
    const config = await this.config();
    if (!config.publishEnabled) return null;
    const fresh = await this.notion.page(row.id);
    const timing = timingFor(fresh);
    if (!eligible(fresh, config.authorization) || !timing || !contentReady(fresh) ||
        inputFingerprint(fresh) !== fingerprint || existingDelivery(fresh.delivery[group.key])) return null;
    const window = deliveryWindow(fresh, timing, this.now());
    if (mode === 'schedule' ? window !== 'future' : window !== 'due') return null;
    return config;
  }

  async deliver(row, group, timing, window, image) {
    const record = this.journal.get(row.id, group.key);
    if ((record && (record.state !== 'blocked' || record.retry_after > this.now())) ||
        existingDelivery(row.delivery[group.key]) ||
        (row.delivery[group.key]?.status === 'Needs attention' && !record)) return;
    if (window === 'late') return this.block(row, group.key, 'late');
    const deferKey = `${row.id}/${group.key}`;
    if (window === 'future' && this.defer.get(deferKey) === timing.publishAt) return;
    if (window !== 'future') this.defer.delete(deferKey);
    const mode = window === 'future' ? 'schedule' : 'post';
    const fingerprint = inputFingerprint(row);
    let attempted = false;
    let composer;
    try {
      const config = await this.config();
      if (!config.publishEnabled) return;
      composer = await this.browser.prepare(group, row.caption, await image(), config.authorization.facebookProfileUrl);
      this.journal.clearAlert('facebook-sign-in');
      if (mode === 'schedule' && !(await composer.prepareSchedule(timing.dueAt))) {
        this.defer.set(deferKey, timing.publishAt);
        this.log(`${group.key} · ${row.id} · Mac delivery at ${timing.dueAt}`);
        return;
      }
      const result = await composer.commit(mode, async () => {
        const fresh = await this.current(row, group, mode, fingerprint);
        if (!fresh || JSON.stringify(fresh.authorization) !== JSON.stringify(config.authorization)) return false;
        const latest = await this.config();
        if (!latest.publishEnabled || JSON.stringify(latest.authorization) !== JSON.stringify(fresh.authorization)) return false;
        attempted = this.journal.begin(row.id, group.key, fingerprint, this.now());
        return attempted;
      });
      if (!attempted) return;
      const link = result?.link ? groupPermalink(result.link, composer.group ?? group) : null;
      const accepted =
        (result?.state === 'published' && mode === 'post' && link) ||
        (result?.state === 'pending' && mode === 'post') ||
        (result?.state === 'scheduled' && mode === 'schedule');
      this.journal.finish(row.id, group.key,
        accepted ? { state: result.state, status: statuses[result.state], link } : unknown, this.now());
      if (!accepted) await this.alert(`${row.id}/${group.key}/ambiguous`, `${group.name} · ${row.id} · ${actionable.ambiguous}`);
    } catch (error) {
      if (attempted) {
        this.journal.finish(row.id, group.key, unknown, this.now());
        await this.alert(`${row.id}/${group.key}/ambiguous`, `${group.name} · ${row.id} · ${actionable.ambiguous}`);
      } else {
        await this.block(row, group.key, error instanceof DeliveryError ? error.code : 'composer');
      }
    } finally {
      await composer?.close().catch(() => {});
    }
  }

  async feature(row) {
    const posted = this.journal.get(row.id, 'rope-burn');
    if (posted?.state !== 'published' || !posted.link || row.featured === 'Pinned') return;
    const existing = this.journal.get(row.id, feature);
    if (existing && (existing.state !== 'blocked' || existing.retry_after > this.now())) return;
    let browser;
    let attempted = false;
    try {
      const initial = await this.config();
      if (!initial.publishEnabled || !initial.authorization.featureRopeBurn) return;
      browser = await this.browser.prepareFeature(posted.link, row.caption, initial.authorization.facebookProfileUrl);
      if (!browser) return;
      const verified = await browser.commit(async () => {
        const fresh = await this.notion.page(row.id);
        const config = await this.config();
        if (!config.publishEnabled || !config.authorization.featureRopeBurn || !eligible(fresh, config.authorization) ||
            fresh.featured === 'Pinned' || inputFingerprint(fresh) !== inputFingerprint(row) ||
            JSON.stringify(config.authorization) !== JSON.stringify(initial.authorization)) return false;
        attempted = this.journal.begin(row.id, feature, inputFingerprint(row), this.now());
        return attempted;
      });
      if (!attempted) return;
      this.journal.finish(row.id, feature, verified ? { state: 'pinned', status: 'Pinned' } : unknown, this.now());
      if (!verified) await this.alert(`${row.id}/${feature}/ambiguous`, `${row.id} · ${actionable.ambiguous}`);
    } catch (error) {
      if (attempted) {
        this.journal.finish(row.id, feature, unknown, this.now());
        await this.alert(`${row.id}/${feature}/ambiguous`, `${row.id} · ${actionable.ambiguous}`);
      } else {
        await this.block(row, feature, error instanceof DeliveryError ? error.code : 'composer');
      }
    } finally {
      await browser?.close().catch(() => {});
    }
  }

  async reconcilePublished() {
    for (const entry of this.journal.list().filter(record =>
      ['scheduled', 'pending', 'unknown'].includes(record.state) && record.destination !== feature)) {
      const config = await this.config();
      if (!config.publishEnabled) return;
      const row = await this.notion.page(entry.page).catch(() => null);
      const group = GROUPS.find(candidate => candidate.key === entry.destination);
      const link = entry.link ?? row?.delivery[entry.destination]?.link;
      if (!row || !group || !eligible(row, config.authorization)) continue;
      if (inputFingerprint(row) !== entry.fingerprint) continue;
      const key = `${entry.page}/${entry.destination}`;
      const target = Date.parse(row.publishAt);
      if (this.now() < Math.max(target, this.reconcileAfter.get(key) ?? 0)) continue;
      this.reconcileAfter.set(key, this.now() + preflightDelay);
      try {
        const verified = link
          ? await this.browser.verifyPermalink(group, link, row.caption, config.authorization.facebookProfileUrl)
          : await this.browser.findPublished(group, row.caption, config.authorization.facebookProfileUrl,
            Math.max(target, entry.updated));
        if (verified) this.journal.resolve(entry.page, entry.destination,
          { state: 'published', status: 'Published', link: verified }, this.now());
      } catch (error) {
        if (error instanceof DeliveryError && error.code === 'authentication') {
          await this.alert('facebook-sign-in', actionable.authentication);
        }
      }
    }
  }

  async tick() {
    const initial = await this.config();
    if (!initial.publishEnabled) return;
    for (const entry of this.journal.pendingWrites().filter(record => record.state === 'unknown')) {
      await this.alert(`${entry.page}/${entry.destination}/ambiguous`,
        `${entry.destination} · ${entry.page} · ${actionable.ambiguous}`);
    }
    await this.flush();
    await this.reconcilePublished();
    for await (const row of this.notion.pages(initial.authorization.cutover)) {
      const config = await this.config();
      if (!config.publishEnabled) return;
      if (!eligible(row, config.authorization)) continue;
      const timing = timingFor(row);
      if (!timing || !contentReady(row)) {
        if (this.now() - Date.parse(row.createdAt) > preflightDelay) {
          const code = timing ? 'content' : 'timing';
          for (const group of GROUPS.filter(group => !existingDelivery(row.delivery[group.key]))) {
            await this.block(row, group.key, code);
          }
        }
        continue;
      }
      const window = deliveryWindow(row, timing, this.now());
      let downloaded;
      const image = () => downloaded ??= this.image(row.file).catch(() => { throw new DeliveryError('media'); });
      for (const group of GROUPS) {
        if (!(await this.config()).publishEnabled) return;
        await this.deliver(row, group, timing, window, image);
      }
      await this.feature(row);
      await this.flush();
    }
    await this.flush();
  }
}
