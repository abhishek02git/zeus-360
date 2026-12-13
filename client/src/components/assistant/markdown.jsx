// Safe markdown subset for answers (spec 3.6): paragraphs, **bold**, bullet lists (max 6), [text](/internal) links, [n] citations.
// Built from React elements only; headings, images, code and raw HTML are reduced to plain text or dropped.
import { Fragment } from 'react';
import { Link } from 'react-router-dom';

const INLINE = /\*\*([^*]+)\*\*|!\[[^\]]*\]\([^)]*\)|\[([^\]]+)\]\(([^)\s]+)\)|\[(\d{1,2})\]|(?<=^|\s)(\/(?:catalogue|documents|supply-chain|manufacturing|compliance|complaints|reports|enquiries|commercial|sustainability|testing)\/[^\s)]*[^\s).,;:])/g;

function inline(text, { onCite, sources }) {
  const s = String(text).replace(/<[^>]*>/g, '').replace(/`/g, '');
  const out = []; let last = 0; let m; let k = 0;
  INLINE.lastIndex = 0;
  while ((m = INLINE.exec(s))) {
    if (m.index > last) out.push(<Fragment key={k++}>{s.slice(last, m.index)}</Fragment>);
    if (m[1] != null) out.push(<strong key={k++} className="font-semibold">{m[1]}</strong>);
    else if (m[2] != null) {
      const href = m[3];
      if (href.startsWith('/') && !href.startsWith('//')) out.push(<Link key={k++} to={href} className="link">{m[2]}</Link>);
      else out.push(<Fragment key={k++}>{m[2]}</Fragment>);
    } else if (m[5] != null) {
      out.push(<Link key={k++} to={m[5]} className="link">{m[5]}</Link>);
    } else if (m[4] != null) {
      const n = +m[4]; const src = sources?.find(x => x.n === n);
      if (src && onCite) out.push(
        <button key={k++} type="button" onClick={() => onCite(n)} aria-label={`Source ${n}: ${src.title}`}
          className="mx-px align-super text-caption leading-none text-ai-fg hover:underline">[{n}]</button>);
      else if (src) out.push(<span key={k++} className="align-super text-caption leading-none text-ink-500">[{n}]</span>);
    }
    last = INLINE.lastIndex;
  }
  if (last < s.length) out.push(<Fragment key={k++}>{s.slice(last)}</Fragment>);
  return out;
}

export function Markdown({ text, onCite, sources, className }) {
  const lines = String(text || '').replace(/```[\s\S]*?(```|$)/g, '').split(/\r?\n/);
  const blocks = []; let para = []; let list = null;
  const endPara = () => { if (para.length) { blocks.push({ t: 'p', text: para.join(' ') }); para = []; } };
  const endList = () => { if (list) { blocks.push({ t: 'ul', items: list.slice(0, 6) }); list = null; } };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { endPara(); endList(); continue; }
    const li = /^(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
    if (li) { endPara(); (list ||= []).push(li[1]); continue; }
    endList();
    para.push(line.replace(/^#{1,6}\s+/, '').replace(/^>\s?/, ''));
  }
  endPara(); endList();
  const ctx = { onCite, sources };
  return (
    <div className={className || 'space-y-2'}>
      {blocks.map((b, i) => b.t === 'p'
        ? <p key={i}>{inline(b.text, ctx)}</p>
        : <ul key={i} className="list-disc space-y-1 pl-5">{b.items.map((it, j) => <li key={j}>{inline(it, ctx)}</li>)}</ul>)}
    </div>
  );
}
