// Deterministic pseudo-random helpers (mulberry32) so `npm run seed` always produces the same data.
export function rng(seed = 1) {
  let a = seed >>> 0;
  const next = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const r = {
    next,
    /** float in [min, max) */
    float: (min = 0, max = 1) => min + next() * (max - min),
    /** integer in [min, max] */
    int: (min, max) => Math.floor(min + next() * (max - min + 1)),
    /** true with probability p */
    chance: p => next() < p,
    pick: arr => arr[Math.floor(next() * arr.length)],
    /** multiplicative noise around 1, ±pct */
    noise: pct => 1 + (next() * 2 - 1) * pct,
    /** normal-ish (sum of 3 uniforms) */
    normal: (mean, sd) => mean + ((next() + next() + next()) / 3 - 0.5) * 2 * sd * 1.73,
    shuffle: arr => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; },
    /** child generator with an independent stream */
    fork: salt => rng(Math.floor(next() * 1e9) ^ salt),
  };
  return r;
}
