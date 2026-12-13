// Seed step 99: rebuild the full-text search index (NAV-048) from everything generated before it.
import { reindexAll } from '../../src/lib/search.js';

export function generate() {
  const counts = reindexAll();
  console.log('  search index:', Object.entries(counts).map(([t, n]) => `${t} ${n}`).join(', '));
}
