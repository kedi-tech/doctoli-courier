/**
 * Asking a clinician without going to the clinic.
 *
 * A consultation is not a chat. It is one structured question — what you feel,
 * for how long, how badly — answered once by a named clinician who may attach
 * a prescription. Structuring it matters: a clinician triaging twenty of these
 * needs duration and severity in a fixed place, and a patient in pain should
 * not have to know what a doctor needs to be told.
 *
 * The safety rule lives on the clinic side, where the answer is written: some
 * descriptions must be sent to an emergency room rather than answered. This
 * app deliberately does not soften that — it shows the referral exactly as the
 * clinician sent it.
 */

export const ConsultationStatus = {
  ENVOYEE: 'ENVOYEE',
  EN_EXAMEN: 'EN_EXAMEN',
  REPONDUE: 'REPONDUE',
  ORDONNANCE_EMISE: 'ORDONNANCE_EMISE',
  ORIENTEE_URGENCE: 'ORIENTEE_URGENCE',
  CLOTUREE: 'CLOTUREE',
} as const;

export type ConsultationStatus = (typeof ConsultationStatus)[keyof typeof ConsultationStatus];

/*
 * The wording for these states — the two-word badge and the sentence a patient
 * reads — lives in the `common` dictionary under `@/i18n`, as
 * `consultationBadge` and `consultationStatus`. A state is a fact about the
 * request; what it is called depends on who is reading.
 */

export type Severity = 'legere' | 'moderee' | 'severe';

/** The line the patient's own prescription arrives on, ready to order. */
export type IssuedPrescription = {
  id: string;
  clinicName: string;
  prescriberName: string;
  issuedAt: Date;
  expiresAt: Date;
  diagnosis?: string;
  lines: { id: string; label: string; posology: string; durationDays: number }[];
  /** Set once the patient has forwarded it to a pharmacy. */
  sentToPharmacy?: { pharmacyName: string; orderId: string };
};

export type ConsultationView = {
  id: string;
  createdAt: Date;
  status: ConsultationStatus;
  description: string;
  durationDays: number;
  severity: Severity;
  temperatureC?: number;
  attachmentUris: string[];
  clinicName: string;
  reply?: { body: string; author: string; sentAt: Date };
  prescription?: IssuedPrescription;
};

export type NewConsultationDraft = {
  clinicId: string;
  description: string;
  durationDays: number;
  severity: Severity;
  temperatureC?: number;
  knownAllergies?: string;
  currentTreatments?: string;
  attachmentUris: string[];
};

/**
 * The minimum a clinician can safely answer from. Shorter than this and the
 * request comes back as a question, which wastes a day for someone who is
 * already unwell.
 */
export const MIN_DESCRIPTION_LENGTH = 20;

export function isDescriptionUsable(description: string): boolean {
  return description.trim().length >= MIN_DESCRIPTION_LENGTH;
}

/** Whether the patient still has something to wait for. */
export function isAwaitingReply(status: ConsultationStatus): boolean {
  return status === ConsultationStatus.ENVOYEE || status === ConsultationStatus.EN_EXAMEN;
}
