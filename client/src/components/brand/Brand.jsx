// Brand placeholders until the real logo files arrive in /public/brand/ (spec DS-140/141).
// No trademark artwork is invented: Zeus is a simple monogram + wordmark, Circle K is plain text.
import { cx } from '../ui/core.jsx';

/** App mark: navy rounded square with an italic Z and a gold orbit. */
export function ZeusMark({ size = 28, className }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} role="img" aria-label="Zeus 360">
      <rect width="32" height="32" rx="8" fill="#003B7C" />
      <text x="16" y="22" textAnchor="middle" fontFamily="Inter Variable, Inter, sans-serif" fontSize="17" fontWeight="800" fontStyle="italic" fill="#FFFFFF">Z</text>
      <path d="M6.5 24.5 A12 12 0 0 0 26.5 9" fill="none" stroke="#F7B508" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function ZeusLogo({ tone = 'white', className }) {
  const c = tone === 'white' ? 'text-white' : 'text-brand-navy';
  return (
    <span className={cx('inline-flex flex-col items-start leading-none', c, className)} aria-label="Zeus Packaging" role="img">
      <span className="text-[24px] font-extrabold italic tracking-tight">Zeus</span>
      <span className="mt-0.5 text-[9px] font-semibold tracking-[0.3em] opacity-80">PACKAGING</span>
    </span>
  );
}

export function CircleKMark({ className, tone = 'light' }) {
  return (
    <span role="img" aria-label="Circle K" className={cx('inline-flex h-8 items-center rounded-md border px-2.5 text-[13px] font-bold tracking-wide',
      tone === 'light' ? 'border-white/40 text-white' : 'border-line text-ink-900', className)}>
      CIRCLE K
    </span>
  );
}

export function Zeus360Mark({ tone = 'white', size = 22, className }) {
  const fill = tone === 'white' ? '#FFFFFF' : '#0F172A';
  return (
    <svg role="img" aria-label="Zeus 360" className={className} height={size * 1.4} viewBox="0 0 140 32">
      <text x="0" y="23" fontFamily="Inter Variable, Inter, sans-serif" fontSize="22" fontWeight="700" letterSpacing="-0.5" fill={fill}>Zeus 360°</text>
      <path d="M74 28 C 96 34, 130 26, 136 8" fill="none" stroke="#F7B508" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export const Divider = () => <span className="mx-4 h-7 w-px bg-white/25" aria-hidden />;
