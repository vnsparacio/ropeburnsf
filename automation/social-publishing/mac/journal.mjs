import { DatabaseSync } from 'node:sqlite';

export class Journal {
  constructor(path) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS delivery (
        page TEXT NOT NULL, destination TEXT NOT NULL, state TEXT NOT NULL,
        status TEXT, link TEXT, detail TEXT, fingerprint TEXT,
        updated INTEGER NOT NULL, retry_after INTEGER, dirty INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (page, destination)
      );
      CREATE TABLE IF NOT EXISTS alerts (
        key TEXT PRIMARY KEY, created INTEGER NOT NULL
      );
    `);
  }

  get(page, group) {
    return this.db.prepare('SELECT * FROM delivery WHERE page = ? AND destination = ?').get(page, group);
  }

  list() {
    return this.db.prepare('SELECT * FROM delivery ORDER BY updated DESC').all();
  }

  pendingWrites() {
    return this.db.prepare('SELECT * FROM delivery WHERE dirty = 1 ORDER BY updated').all();
  }

  begin(page, group, fingerprint, now) {
    return this.db.prepare(`
      INSERT INTO delivery (page, destination, state, fingerprint, updated)
      VALUES (?, ?, 'attempting', ?, ?)
      ON CONFLICT (page, destination) DO UPDATE SET
        state = 'attempting', fingerprint = excluded.fingerprint, updated = excluded.updated,
        status = NULL, link = NULL, detail = NULL, retry_after = NULL, dirty = 0
      WHERE delivery.state = 'blocked' AND delivery.retry_after <= excluded.updated
    `).run(page, group, fingerprint, now).changes === 1;
  }

  block(page, group, detail, now, retryAfter) {
    this.db.prepare(`
      INSERT INTO delivery (page, destination, state, status, detail, updated, retry_after, dirty)
      VALUES (?, ?, 'blocked', 'Needs attention', ?, ?, ?, 1)
      ON CONFLICT (page, destination) DO UPDATE SET
        detail = excluded.detail, updated = excluded.updated, retry_after = excluded.retry_after,
        dirty = CASE WHEN delivery.detail = excluded.detail THEN delivery.dirty ELSE 1 END
      WHERE delivery.state = 'blocked'
    `).run(page, group, detail, now, retryAfter);
  }

  finish(page, group, outcome, now) {
    const { state, status, link = null, detail = null } = outcome;
    return this.db.prepare(`
      UPDATE delivery SET state = ?, status = ?, link = ?, detail = ?, updated = ?, dirty = 1
      WHERE page = ? AND destination = ? AND state = 'attempting'
    `).run(state, status, link, detail, now, page, group).changes === 1;
  }

  recover(now) {
    return this.db.prepare(`
      UPDATE delivery SET state = 'unknown', status = 'Needs attention', detail = 'ambiguous',
        updated = ?, dirty = 1 WHERE state = 'attempting'
    `).run(now).changes;
  }

  resolve(page, group, outcome, now) {
    return this.db.prepare(`
      UPDATE delivery SET state = ?, status = ?, link = ?, detail = NULL, updated = ?, dirty = 1
      WHERE page = ? AND destination = ? AND state IN ('unknown', 'pending', 'scheduled')
    `).run(outcome.state, outcome.status, outcome.link ?? null, now, page, group).changes === 1;
  }

  synced(entry) {
    this.db.prepare(`
      UPDATE delivery SET dirty = 0
      WHERE page = ? AND destination = ? AND updated = ? AND state = ? AND status IS ? AND link IS ?
    `).run(entry.page, entry.destination, entry.updated, entry.state, entry.status, entry.link);
  }

  alertOnce(key, now) {
    return this.db.prepare('INSERT OR IGNORE INTO alerts (key, created) VALUES (?, ?)').run(key, now).changes === 1;
  }

  clearAlert(key) {
    this.db.prepare('DELETE FROM alerts WHERE key = ?').run(key);
  }

  close() { this.db.close(); }
}
