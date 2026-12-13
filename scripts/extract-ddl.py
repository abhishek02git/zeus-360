import re, io
spec = io.open('docs/ZEUS-360-SPEC.md', encoding='utf8').read()
st = spec.index('## 6.1 Final database schema'); s = spec.index('```sql', st) + 6; e = spec.index('```', s)
ddl = spec[s:e]
AUD = 'created_at TEXT, updated_at TEXT'
EXT = "source TEXT NOT NULL DEFAULT 'seed', external_id TEXT, synced_at TEXT"
out = []; i = 0
while True:
    k = ddl.find('CREATE TABLE', i)
    if k < 0: break
    j = ddl.index('(', k); depth = 0; p = j
    while True:
        c = ddl[p]
        if c == '-' and ddl[p:p+2] == '--':
            p = ddl.index('\n', p); continue
        if c == '(': depth += 1
        elif c == ')':
            depth -= 1
            if depth == 0: break
        p += 1
    eol = ddl.find('\n', p); eol = len(ddl) if eol < 0 else eol
    body = ddl[k:p]; trailing = ddl[p:eol]
    span = body + trailing
    aud = '+audit' in span; ext = '+ext' in span
    body = re.sub(r'--\s*\+audit(\s*\+ext)?|--\s*\+ext', '', body).rstrip()
    cols = ', '.join(x for x in [AUD if aud else None, EXT if ext else None] if x)
    if cols:
        m = re.search(r',\s*(PRIMARY KEY|UNIQUE|FOREIGN KEY)\s*\(', body)
        if m: body = body[:m.start()] + ',\n  ' + cols + body[m.start():]
        else: body += ',\n  ' + cols
    out.append(body + ');')
    i = eol
io.open('server/migrations/001_init.sql', 'w', encoding='utf8').write('-- Generated from docs/ZEUS-360-SPEC.md section 6.1 (scripts/extract-ddl.py)\n' + '\n\n'.join(out) + '\n')
print(len(out), 'tables')
