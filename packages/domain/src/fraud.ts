/**
 * Fraud signals shown to insurers. The grouped signals (doublon_ordonnance,
 * multi_pharmacies, frequence_anormale) carry one signal per group of claims,
 * so an insurer reviews a case rather than a pile of rows; plafond_depasse and
 * ecart_position are raised per claim, since each such claim is its own case.
 */

import { DELIVERY_VARIANCE_FLAG_METRES } from './checkpoint';
import type { Gnf } from './money';

export type FraudSignalKind =
  | 'doublon_ordonnance'
  | 'multi_pharmacies'
  | 'plafond_depasse'
  | 'ecart_position'
  | 'frequence_anormale';

const KIND_ORDER: readonly FraudSignalKind[] = [
  'doublon_ordonnance',
  'multi_pharmacies',
  'plafond_depasse',
  'ecart_position',
  'frequence_anormale',
];

export type ClaimForFraud = {
  id: string;
  memberId: string;
  pharmacyId: string;
  /** `fingerprint()` from prescription-checks, which already names the beneficiary. */
  prescriptionFingerprint: string;
  amount: Gnf;
  submittedAt: Date;
  locationVarianceMetres?: number;
};

export type FraudSignal = { kind: FraudSignalKind; claimIds: string[]; memberId: string };

const WINDOW_MS = 7 * 86_400_000;
const FREQUENCY_THRESHOLD = 4;

function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const i of items) {
    const k = key(i);
    const list = out.get(k);
    if (list) list.push(i);
    else out.set(k, [i]);
  }
  return out;
}

/**
 * `consumedFor(memberId)` is the member's consumption EXCLUDING the claims in
 * `claims`: the running total starts there and adds each claim in submission
 * order, so a figure that already includes them would count them twice.
 *
 * doublon_ordonnance and multi_pharmacies group per member and fingerprint.
 * The fingerprint names the beneficiary, so the same standard prescription for
 * two patients never groups; a forged paper reused across members is not
 * detected here (a future signal, see BACKEND-REQUIREMENTS §5.8).
 */
export function detectFraud(
  claims: ClaimForFraud[],
  ctx: { ceilingFor: (memberId: string) => Gnf; consumedFor: (memberId: string) => Gnf },
): FraudSignal[] {
  const signals: FraudSignal[] = [];
  const push = (kind: FraudSignalKind, group: ClaimForFraud[]) =>
    signals.push({
      kind,
      claimIds: group.map((c) => c.id).sort(),
      memberId: group[0]!.memberId,
    });

  const byFingerprint = groupBy(claims, (c) => `${c.memberId}\u0000${c.prescriptionFingerprint}`);
  for (const group of byFingerprint.values()) {
    if (new Set(group.map((c) => c.pharmacyId)).size >= 2) push('multi_pharmacies', group);
  }
  const byPharmacyFp = groupBy(
    claims,
    (c) => `${c.memberId}\u0000${c.pharmacyId}\u0000${c.prescriptionFingerprint}`,
  );
  for (const group of byPharmacyFp.values()) {
    if (group.length >= 2) push('doublon_ordonnance', group);
  }

  const byMember = groupBy(claims, (c) => c.memberId);
  for (const [memberId, all] of byMember) {
    const sorted = [...all].sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime());

    const ceiling = ctx.ceilingFor(memberId);
    let running: number = ctx.consumedFor(memberId);
    for (const c of sorted) {
      running += c.amount;
      if (running > ceiling) push('plafond_depasse', [c]);
    }

    // Sliding window; keep the largest (earliest on ties).
    let best: ClaimForFraud[] = [];
    let lo = 0;
    for (let hi = 0; hi < sorted.length; hi++) {
      while (sorted[hi]!.submittedAt.getTime() - sorted[lo]!.submittedAt.getTime() > WINDOW_MS) lo++;
      if (hi - lo + 1 > best.length) best = sorted.slice(lo, hi + 1);
    }
    if (best.length >= FREQUENCY_THRESHOLD) push('frequence_anormale', best);
  }

  for (const c of claims) {
    if (c.locationVarianceMetres !== undefined && c.locationVarianceMetres > DELIVERY_VARIANCE_FLAG_METRES) {
      push('ecart_position', [c]);
    }
  }

  return signals.sort(
    (a, b) =>
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
      a.memberId.localeCompare(b.memberId) ||
      a.claimIds[0]!.localeCompare(b.claimIds[0]!),
  );
}

export function fraudLabel(k: FraudSignalKind): string {
  switch (k) {
    case 'doublon_ordonnance':
      return 'Ordonnance facturée deux fois';
    case 'multi_pharmacies':
      return 'Même ordonnance dans plusieurs pharmacies';
    case 'plafond_depasse':
      return 'Plafond annuel dépassé';
    case 'ecart_position':
      return "Livraison loin de l'adresse";
    case 'frequence_anormale':
      return 'Fréquence de réclamations anormale';
  }
}
