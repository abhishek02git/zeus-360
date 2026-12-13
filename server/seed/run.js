// npm run seed — rebuilds the database from the mock world (deterministic). Spec DATA-010..014, plan §5–7.
// Steps: delete DB → migrate → reference data → generators in seed/generate/NN-*.js (each exports `generate(ctx)`).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resetSchema, migrate, tx, all } from '../src/db.js';
import { seedReference } from './reference.js';
import { rng } from './rng.js';
import * as W from './world.js';

if (process.env.NODE_ENV === 'production' && !process.argv.includes('--force-empty-db')) {
  console.error('Refusing to seed in production.'); process.exit(1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const t0 = Date.now();
resetSchema();
migrate();

const ctx = { rand: rng(360), world: W, asAt: W.AS_AT };
tx(() => seedReference(ctx));
console.log(`reference data      ${Date.now() - t0} ms`);

const genDir = path.join(here, 'generate');
if (fs.existsSync(genDir)) {
  for (const f of fs.readdirSync(genDir).filter(f => /^\d+.*\.js$/.test(f)).sort()) {
    const t = Date.now();
    const mod = await import(pathToFileURL(path.join(genDir, f)).href);
    await mod.generate(ctx);
    console.log(`${f.padEnd(20)}${Date.now() - t} ms`);
  }
}

const bad = all('PRAGMA foreign_key_check');
if (bad.length) { console.error('Foreign key violations:', bad.slice(0, 10)); process.exit(1); }
console.log(`\nSeed complete in ${((Date.now() - t0) / 1000).toFixed(1)} s. Users (password "${ctx.password}"):`);
for (const u of W.USERS) console.log(`  ${u.email.padEnd(32)} ${u.role}`);
