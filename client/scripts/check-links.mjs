// Link check (UI-FLOW-AND-NAVIGATION.md 5, item 27). Run: npm run check:links
// 1. Record URLs must be built with lib/links.js (linkTo.*), not by hand: `/supply-chain/orders/${ref}` is flagged.
// 2. Every in-app path written in the client must match a route in routes.js (or a redirect), so a link cannot 404.
// API calls (api(), download(), openInline(), useApi(), fetch()) are skipped: their paths are API paths, not routes.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const ALLOWED = new Set(['lib/links.js', 'lib/sections.js', 'routes.js']);
// Files being changed in parallel by another owner: reported as warnings, not failures, until they are migrated.
const WARN_ONLY = [];
const SECTIONS = ['supply-chain', 'catalogue', 'manufacturing', 'testing', 'compliance', 'sustainability', 'documents', 'commercial', 'innovation', 'reports', 'complaints', 'enquiries', 'admin', 'traceability', 'search', 'notifications', 'profile', 'help', 'assistant', 'executive'];
const RECORD_BASES = ['/supply-chain/orders/', '/supply-chain/shipments/', '/catalogue/products/', '/manufacturing/batches/', '/manufacturing/sites/', '/compliance/regulations/', '/documents/', '/innovation/', '/complaints/', '/reports/', '/enquiries/', '/admin/users/'];
const NOT_RECORD = /^\/(documents\/(browse|alerts|access)|innovation\/new|complaints\/new|enquiries\/new|reports\/builder|supply-chain\/orders\/new)\b/;

// Route patterns from routes.js
const routesSrc = readFileSync(join(root, 'routes.js'), 'utf8');
const patterns = [...routesSrc.matchAll(/(?:path|from):\s*'([^']+)'/g)].map(m => m[1]);
const toRe = p => new RegExp('^' + p.replace(/:[^/]+/g, '[^/]+') + '/?$');
const routeRes = patterns.map(toRe);

const files = [];
(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(jsx?|md)$/.test(f)) files.push(p); } })(root);

const API_CTX = /(api|download|openInline|useApi|fetch|authFetch|queryFn)\s*\(?[^()]{0,80}$/;
const problems = [];
for (const file of files) {
  const rel = relative(root, file).replace(/\\/g, '/');
  if (ALLOWED.has(rel)) continue;
  const text = readFileSync(file, 'utf8');
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    if (/^\s*(\/\/|\*)/.test(line)) return; // comments
    // quoted, template and markdown-link paths
    const re = /(['"`(])(\/(?:[a-z][a-z-]*)(?:[^'"`\s)]*))/g;
    let m;
    while ((m = re.exec(line))) {
      const raw = m[2]; const before = line.slice(0, m.index);
      if (!SECTIONS.includes(raw.slice(1).split(/[/?#$]/)[0])) continue;
      if (API_CTX.test(before)) continue;
      if (/\bmatch:\s*$/.test(before)) continue; // sidebar prefix, not a link
      // `${…}` straight after a segment is a query/hash suffix; after a slash it is a path parameter.
      const path = raw.split(/[?#]/)[0].replace(/([^/])\$\{.*$/, '$1').replace(/\$\{[^}]*\}?/g, 'X').replace(/\/$/, '') || '/';
      // 1. hand-built record URL
      if (m[1] === '`' && RECORD_BASES.some(b => raw.startsWith(b + '${')) && !NOT_RECORD.test(raw)) {
        problems.push(`${rel}:${i + 1}  hand-built record URL ${raw.slice(0, 60)} → use linkTo.*`);
        continue;
      }
      // 2. path must match a route
      if (!routeRes.some(r => r.test(path))) problems.push(`${rel}:${i + 1}  no route matches ${raw.slice(0, 60)}`);
    }
  });
}
const warn = problems.filter(x => WARN_ONLY.some(r => r.test(x.split(':')[0])));
const fail = problems.filter(x => !warn.includes(x));
if (warn.length) console.log(`Warnings (files owned elsewhere, migrate later):\n${warn.join('\n')}\n`);
if (fail.length) { console.log(fail.join('\n')); console.log(`\n${fail.length} link problem(s).`); process.exit(1); }
console.log(`Links OK (${files.length} files checked).`);
