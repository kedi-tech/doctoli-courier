/**
 * The medicine catalogue, and the rule that governs who may buy what.
 *
 * There are two ways a patient reaches a pharmacy in DÔCTÔLI: by
 * photographing a prescription, or by looking a medicine up themselves. The
 * second path is convenient and it is also the one that, left unguarded, turns
 * the app into an over-the-counter antibiotic vending machine. Antimicrobial
 * resistance in West Africa is driven in large part by exactly that.
 *
 * So dispensing status is a property of the catalogue item, checked in the
 * domain rather than in a screen. A `liste_i` or `liste_ii` medicine cannot be
 * added to a direct basket at all — not hidden from the search results, but
 * refused by `assertDirectOrderable` no matter which client asks.
 */

import type { Gnf } from './money';

/**
 * Guinea follows the French dispensing lists. `libre` is what a pharmacist may
 * hand over on request; the two listed classes require a prescription and
 * carry a dispensing record.
 */
export const DispensingClass = {
  /** Over the counter. Paracetamol, ORS, antiseptics, most antimalarial tests. */
  LIBRE: 'libre',
  /** Prescription required. Antibiotics, most antihypertensives. */
  LISTE_I: 'liste_i',
  /** Prescription required, renewal restricted. Psychotropics, opioids. */
  LISTE_II: 'liste_ii',
} as const;

export type DispensingClass = (typeof DispensingClass)[keyof typeof DispensingClass];

export type CatalogueItemId = string;

export type CatalogueItem = {
  id: CatalogueItemId;
  /** As printed on the box, e.g. `Paracétamol 500mg — boîte de 20`. */
  label: string;
  /** The molecule, so a search for "paracetamol" finds Doliprane. */
  activeIngredient: string;
  form: 'comprimé' | 'gélule' | 'sirop' | 'sachet' | 'injectable' | 'pommade' | 'dispositif';
  dispensingClass: DispensingClass;
  unitPrice: Gnf;
  /**
   * Stock is per pharmacy and moves all day. A patient sees it as an
   * indication, never a reservation — the pharmacy confirms on the order.
   */
  inStock: boolean;
  /** Shown on the direct-order path so a patient knows what they are taking. */
  shortIndication?: string;
};

export function requiresPrescription(item: CatalogueItem): boolean {
  return item.dispensingClass !== DispensingClass.LIBRE;
}

/*
 * The badge wording for a dispensing class lives in the `common` dictionary
 * under `@/i18n`, as `dispensing`. The class itself is a legal fact; its label
 * is a matter of who is reading.
 */

export class PrescriptionRequiredError extends Error {
  constructor(readonly item: CatalogueItem) {
    // French, because the counter shows this message to the pharmacist as is.
    super(`${item.label} ne peut pas être vendu sans ordonnance`);
    this.name = 'PrescriptionRequiredError';
  }
}

/**
 * The gate for the direct-order path. Called by the basket, by the mock API,
 * and by the pharmacy when it confirms a direct order — three times on
 * purpose, because a rule enforced only at the point of entry is a rule that
 * a future screen forgets to call.
 */
export function assertDirectOrderable(item: CatalogueItem): void {
  if (requiresPrescription(item)) {
    throw new PrescriptionRequiredError(item);
  }
}

export function isDirectOrderable(item: CatalogueItem): boolean {
  return !requiresPrescription(item);
}

/**
 * Substring search over label and molecule, accent-insensitive.
 *
 * A patient types "parcetamol" or "paracétamol" depending on their keyboard,
 * and a search that only matches the accented spelling looks broken to
 * everyone typing on a phone with a French layout they did not choose.
 */
export function searchCatalogue(items: CatalogueItem[], query: string): CatalogueItem[] {
  const needle = fold(query.trim());
  if (!needle) return items;
  return items.filter(
    (item) => fold(item.label).includes(needle) || fold(item.activeIngredient).includes(needle),
  );
}

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}
