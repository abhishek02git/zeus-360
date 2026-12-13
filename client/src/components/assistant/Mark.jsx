// Ask Zeus AI mark: a four-point sparkle in the Breeze-style orange -> magenta -> purple gradient.
import { useId } from 'react';

export function AiMark({ size = 16, className, mono }) {
  const id = useId().replace(/:/g, '');
  const fill = mono ? 'currentColor' : `url(#aig${id})`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className={className} focusable="false">
      {!mono && (
        <defs>
          <linearGradient id={`aig${id}`} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#FF5C35" /><stop offset="0.52" stopColor="#E8368F" /><stop offset="1" stopColor="#7B3FE4" />
          </linearGradient>
        </defs>
      )}
      <path fill={fill} d="M10 2.5c.5 4.6 2.4 6.9 7.5 7.5-5.1.6-7 2.9-7.5 7.5-.5-4.6-2.4-6.9-7.5-7.5 5.1-.6 7-2.9 7.5-7.5Z" />
      <path fill={fill} d="M18 13.5c.3 2.6 1.3 3.7 4 4-2.7.3-3.7 1.4-4 4-.3-2.6-1.3-3.7-4-4 2.7-.3 3.7-1.4 4-4Z" />
    </svg>
  );
}

/** Round gradient avatar holding a white sparkle, used beside answers and in the greeting. */
export function AiAvatar({ size = 28, className = '' }) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-pill bg-ai text-white ${className}`} style={{ width: size, height: size }} aria-hidden>
      <AiMark size={Math.round(size * 0.58)} mono />
    </span>
  );
}
