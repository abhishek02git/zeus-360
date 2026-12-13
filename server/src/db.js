// Database access: node:sqlite (DatabaseSync), numbered migrations, small query helpers.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.join(here, '..');
export const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
export const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(ROOT, 'uploads');
export const MIGRATIONS_DIR = path.join(ROOT, 'migrations');
export const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, 'zeus360.db');

fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export let db = open();

function open() {
  const d = new DatabaseSync(DB_FILE);
  d.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  return d;
}

/** Drop every table, view and trigger (used by the seed; works while the API holds the file open). */
export function resetSchema() {
  db.exec('PRAGMA foreign_keys = OFF');
  const objs = db.prepare(`SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND type IN ('table','view','trigger')
    AND name NOT LIKE 'search_index_%'`).all();
  for (const o of objs.filter(o => o.type !== 'table')) db.exec(`DROP ${o.type.toUpperCase()} IF EXISTS "${o.name}"`);
  for (const o of objs.filter(o => o.type === 'table')) db.exec(`DROP TABLE IF EXISTS "${o.name}"`);
  db.exec('PRAGMA foreign_keys = ON; VACUUM;');
}

/** Apply pending migrations from server/migrations in filename order (spec DATA-003). */
export function migrate() {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const done = new Set(db.prepare('SELECT version FROM schema_migrations').all().map(r => r.version));
  const files = fs.readdirSync(MIGRATIONS_DIR).filter(f => f.endsWith('.sql')).sort();
  const applied = [];
  for (const f of files) {
    const version = f.replace(/\.sql$/, '');
    if (done.has(version)) continue;
    let sql = fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8');
    // 001 also creates schema_migrations; it already exists here.
    sql = sql.replace(/CREATE TABLE schema_migrations[^;]*;/, '');
    tx(() => {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(version, nowIso());
    });
    applied.push(version);
  }
  return applied;
}

// ───────── helpers ─────────
export const all = (sql, ...p) => db.prepare(sql).all(...p.map(norm));
export const get = (sql, ...p) => db.prepare(sql).get(...p.map(norm));
export const run = (sql, ...p) => db.prepare(sql).run(...p.map(norm));
/** Booleans become 0/1 and undefined becomes NULL so callers can pass JS values directly. */
function norm(v) { return v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v; }

let depth = 0;
/** Run fn in a transaction; nested calls join the outer transaction. */
export function tx(fn) {
  if (depth > 0) return fn();
  depth++;
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
  finally { depth--; }
}

/** Insert a row from an object; returns the new id. */
export function insert(table, row) {
  const keys = Object.keys(row);
  const sql = `INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`;
  return Number(run(sql, ...keys.map(k => row[k])).lastInsertRowid);
}

/** Update a row by id from an object of changed columns. */
export function update(table, id, changes, idCol = 'id') {
  const keys = Object.keys(changes);
  if (!keys.length) return;
  run(`UPDATE ${table} SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE ${idCol} = ?`, ...keys.map(k => changes[k]), id);
}

/**
 * Timestamp for new records. When the portal clock is pinned (settings `portal.as_at`, the demo world's "today"),
 * new records get that date with the real time of day, so user actions sort after seeded data and SLA dates make sense.
 */
let asAtCache = { at: 0, value: null };
function pinnedDate() {
  if (Date.now() - asAtCache.at < 30e3) return asAtCache.value;
  let value = null;
  try { value = db.prepare("SELECT value FROM settings WHERE key = 'portal.as_at'").get()?.value || null; } catch { value = null; }
  asAtCache = { at: Date.now(), value };
  return value;
}
export const nowIso = () => {
  const real = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const d = pinnedDate();
  return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}${real.slice(10)}` : real;
};

/** Next reference number for a prefix and year, e.g. ref('ORD') → ORD-2026-0143. */
export function nextRef(prefix, year = new Date().getUTCFullYear(), width = 4) {
  return tx(() => {
    const row = get('SELECT next FROM sequences WHERE prefix = ? AND year = ?', prefix, year);
    const n = row ? row.next : 1;
    if (row) run('UPDATE sequences SET next = ? WHERE prefix = ? AND year = ?', n + 1, prefix, year);
    else run('INSERT INTO sequences (prefix, year, next) VALUES (?, ?, ?)', prefix, year, n + 1);
    return `${prefix}-${year}-${String(n).padStart(width, '0')}`;
  });
}
