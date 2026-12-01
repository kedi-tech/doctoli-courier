/**
 * Why a delivery failed. A fixed list rather than free text: the reason
 * decides what Ops does next (call the patient, re-attempt, return the bag),
 * and a free-text box is how "absent" gets spelt eleven ways.
 */
export const FAILURE_REASONS = {
  absent: 'Patient absent',
  adresse_introuvable: 'Adresse introuvable',
  refus_patient: 'Refus du patient',
  injoignable: 'Patient injoignable',
} as const;

export type FailureReason = keyof typeof FAILURE_REASONS;

export function isFailureReason(value: string): value is FailureReason {
  return Object.prototype.hasOwnProperty.call(FAILURE_REASONS, value);
}
