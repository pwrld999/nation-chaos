// Minimal Cloudflare D1 interface on top of Node's built-in SQLite, so the same API code runs locally and in tests.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
export function openDb(path = ':memory:') {
  const db = new DatabaseSync(path);
  const dir = new URL('../migrations/', import.meta.url).pathname;
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(dir + f, 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    async run() { const r = db.prepare(sql).run(...args); return { success: true, meta: { last_row_id: Number(r.lastInsertRowid), changes: Number(r.changes) } }; },
    async all() { return { success: true, results: db.prepare(sql).all(...args).map(r => ({ ...r })) }; },
    async first(col) { const r = db.prepare(sql).get(...args); return r ? (col ? r[col] ?? null : { ...r }) : null; },
  });
  return { prepare: sql => stmt(sql), exec: async sql => db.exec(sql), batch: async list => Promise.all(list.map(s => s.run())), _raw: db };
}
