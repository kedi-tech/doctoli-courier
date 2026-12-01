import type { CatalogueItemId } from './catalogue';

export type Availability = 'complete' | 'partielle' | 'aucune';

/**
 * How much of a prescription a pharmacy can fill. Duplicate wanted items count
 * once; `missing` keeps first-seen order. An empty prescription is `complete`.
 */
export function prescriptionAvailability(
  wanted: CatalogueItemId[],
  inStock: ReadonlySet<CatalogueItemId>,
): { availability: Availability; missing: CatalogueItemId[] } {
  const unique = [...new Set(wanted)];
  const missing = unique.filter((id) => !inStock.has(id));
  if (missing.length === 0) return { availability: 'complete', missing };
  if (missing.length === unique.length) return { availability: 'aucune', missing };
  return { availability: 'partielle', missing };
}
