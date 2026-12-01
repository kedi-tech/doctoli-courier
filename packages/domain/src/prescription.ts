/**
 * The ordonnance the clinic issues, and the attestation the pharmacy asks for.
 *
 * A prescription written here is the document a patient photographs — or, on
 * the teleconsultation path, receives directly in the app and forwards to a
 * pharmacy in one tap. Either way it is what an insurer reimburses against, so
 * it carries the prescriber, the establishment and a signature date, and it
 * expires. An ordonnance with no expiry is how a course of antibiotics gets
 * re-dispensed six months later for a different illness.
 */

import type { Gnf } from './money';

/** Guinea follows the French dispensing lists; mirrored from the pharmacy. */
export const DispensingClass = {
  LIBRE: 'libre',
  LISTE_I: 'liste_i',
  LISTE_II: 'liste_ii',
} as const;

export type DispensingClass = (typeof DispensingClass)[keyof typeof DispensingClass];

export type PrescriptionLine = {
  id: string;
  /** Molecule and strength, e.g. `Amoxicilline 500mg`. */
  label: string;
  dispensingClass: DispensingClass;
  /** `1 gélule × 3/jour`. Free text: posology does not fit a schema. */
  posology: string;
  durationDays: number;
  /** Guidance for the pharmacist, e.g. `à prendre pendant le repas`. */
  note?: string;
  /** Indicative only; the pharmacy sets the real price on its quote. */
  indicativeUnitPrice?: Gnf;
};

/**
 * How long an ordonnance stays dispensable. Six months is the common ceiling
 * for a renewable treatment in the French system Guinea inherited; an acute
 * course is deliberately shorter and set per prescription.
 */
export const DEFAULT_VALIDITY_DAYS = 30;

export type Prescription = {
  id: string;
  /** The consultation it came out of, when it came from one. */
  consultationId?: string;
  patientId: string;
  patientName: string;
  clinicId: string;
  clinicName: string;
  prescriberName: string;
  /** Ordre des médecins registration; what makes the document accountable. */
  prescriberLicence: string;
  issuedAt: Date;
  expiresAt: Date;
  lines: PrescriptionLine[];
  diagnosis?: string;
  /** Set once the patient has sent it to a pharmacy. */
  sentToPharmacy?: { pharmacyName: string; sentAt: Date; orderId: string };
};

export function isExpired(prescription: Prescription, now: Date = new Date()): boolean {
  return prescription.expiresAt.getTime() <= now.getTime();
}

export function expiryFrom(issuedAt: Date, validityDays: number): Date {
  return new Date(issuedAt.getTime() + validityDays * 24 * 60 * 60 * 1000);
}

/**
 * Whether this prescription may be issued at all from a remote consultation.
 *
 * Liste II — psychotropics, opioids — is the line this product does not cross:
 * those require an in-person examination and a secured prescription pad, and
 * "the doctor typed it into a web console after reading a paragraph" is not
 * that. Enforced in the domain so no screen can be built that bypasses it.
 */
export function assertRemotelyPrescribable(line: PrescriptionLine): void {
  if (line.dispensingClass === DispensingClass.LISTE_II) {
    throw new Error(
      `${line.label} (liste II) ne peut pas être prescrit en téléconsultation : consultation physique requise`,
    );
  }
}

export function isRemotelyPrescribable(line: PrescriptionLine): boolean {
  return line.dispensingClass !== DispensingClass.LISTE_II;
}

/* ------------------------------------------------------------ attestations */

/**
 * A pharmacy has an insured prescription in front of it and wants to know this
 * clinic actually wrote it. The answer feeds the insurer's claim.
 */
export const AttestationStatus = {
  EN_ATTENTE: 'en_attente',
  CONFIRMEE: 'confirmee',
  REFUSEE: 'refusee',
} as const;

export type AttestationStatus = (typeof AttestationStatus)[keyof typeof AttestationStatus];

export function attestationLabel(status: AttestationStatus): string {
  switch (status) {
    case AttestationStatus.EN_ATTENTE:
      return 'En attente';
    case AttestationStatus.CONFIRMEE:
      return 'Confirmée';
    case AttestationStatus.REFUSEE:
      return 'Refusée';
  }
}

export type AttestationRequest = {
  id: string;
  /** The clinic being asked to confirm. Scopes the attestations list. */
  clinicId: string;
  orderId: string;
  pharmacyName: string;
  patientName: string;
  patientDateOfBirth: Date;
  /** What the pharmacy read off the prescription, for the clinic to match. */
  claimedPrescriberName?: string;
  claimedPrescribedOn?: Date;
  prescriptionImageUri?: string;
  insurerName: string;
  requestedAt: Date;
  status: AttestationStatus;
  decidedAt?: Date;
  decidedBy?: string;
  reason?: string;
};
