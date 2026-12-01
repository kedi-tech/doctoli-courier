/**
 * What each demo insurer covers, by catalogue item. An item that is not listed
 * is not covered. The two insurers differ on purpose so the pre-authorisation
 * table visibly changes with the member's insurer.
 *
 * One copy for the patient app and the pharmacy counter: the patient's
 * pre-authorisation and the counter's quote must read the same rates, or the
 * two would disagree on the patient's share. An order snapshots its insurer's
 * formulary at submission; a line the pharmacist adds from the catalogue takes
 * its rate from that snapshot.
 */

import type { FormularyEntry } from './pre-authorisation';
import { bps } from './money';

const FORMULARIES: Record<string, FormularyEntry[]> = {
  // Amoxicilline at the member's own rate; paracétamol needs an accord préalable.
  'ins-mdc': [
    { catalogueItemId: 'cat-amox-500', covered: true },
    { catalogueItemId: 'cat-para-500', covered: true, requiresPriorAuthorisation: true },
  ],
  // The opposite: amoxicilline needs an accord préalable, paracétamol is
  // covered at a fixed 70%, amlodipine at 60%, ibuprofène explicitly excluded.
  'ins-adk': [
    { catalogueItemId: 'cat-amox-500', covered: true, requiresPriorAuthorisation: true },
    { catalogueItemId: 'cat-para-500', covered: true, rateBps: bps(7000) },
    { catalogueItemId: 'cat-amlo', covered: true, rateBps: bps(6000) },
    { catalogueItemId: 'cat-ibu-400', covered: false },
  ],
};

export function formularyFor(insurerId: string): FormularyEntry[] {
  return FORMULARIES[insurerId] ?? [];
}
