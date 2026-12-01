/**
 * Téléconsultation: a patient describes what they feel, a clinician answers.
 *
 * The dangerous version of this product is the one that treats every request
 * as a message to be replied to. Some of what arrives in this inbox is not a
 * consultation at all — it is someone having a stroke typing "j'ai la bouche
 * qui tombe d'un côté" into a phone. So triage is part of the domain, not part
 * of the UI: `detectRedFlags` runs on every request as it arrives, and the
 * console cannot be used to answer a flagged request casually.
 */

export const ConsultationStatus = {
  /** Received, nobody has opened it. */
  NOUVELLE: 'NOUVELLE',
  /** A clinician has it open. Prevents two people answering the same one. */
  EN_EXAMEN: 'EN_EXAMEN',
  /** Answered with advice, no prescription. */
  REPONDUE: 'REPONDUE',
  /** Answered with a prescription the patient can send to a pharmacy. */
  ORDONNANCE_EMISE: 'ORDONNANCE_EMISE',
  /** Cannot be handled remotely; the patient was told to present in person. */
  ORIENTEE_URGENCE: 'ORIENTEE_URGENCE',
  /** Closed without an answer — duplicate, test, or patient withdrew. */
  CLOTUREE: 'CLOTUREE',
} as const;

export type ConsultationStatus = (typeof ConsultationStatus)[keyof typeof ConsultationStatus];

export function statusLabel(status: ConsultationStatus): string {
  switch (status) {
    case ConsultationStatus.NOUVELLE:
      return 'Nouvelle';
    case ConsultationStatus.EN_EXAMEN:
      return 'En examen';
    case ConsultationStatus.REPONDUE:
      return 'Répondue';
    case ConsultationStatus.ORDONNANCE_EMISE:
      return 'Ordonnance émise';
    case ConsultationStatus.ORIENTEE_URGENCE:
      return 'Orientée en urgence';
    case ConsultationStatus.CLOTUREE:
      return 'Clôturée';
  }
}

/** Statuses that still need a clinician. */
export function isOpen(status: ConsultationStatus): boolean {
  return status === ConsultationStatus.NOUVELLE || status === ConsultationStatus.EN_EXAMEN;
}

export type Severity = 'legere' | 'moderee' | 'severe';

export function severityLabel(severity: Severity): string {
  switch (severity) {
    case 'legere':
      return 'Légère';
    case 'moderee':
      return 'Modérée';
    case 'severe':
      return 'Sévère';
  }
}

export type ConsultationRequest = {
  id: string;
  /**
   * The clinic the patient addressed this to. Every read in the console is
   * filtered on it: a doctor sees their own clinic's queue and no other's.
   */
  clinicId: string;
  createdAt: Date;
  patient: {
    id: string;
    fullName: string;
    dateOfBirth: Date;
    phone: string;
    /** Zero when uninsured; decides whether a prescription can be claimed. */
    coverageRateBps: number;
    insurerName?: string;
  };
  /** What the patient typed, verbatim. Never paraphrased in storage. */
  description: string;
  /** How long they have had it, in days. */
  durationDays: number;
  severity: Severity;
  temperatureC?: number;
  /** Allergies and current treatments, as declared by the patient. */
  knownAllergies?: string;
  currentTreatments?: string;
  /** Photos of a rash, a wound, a previous prescription. */
  attachmentUris: string[];
  status: ConsultationStatus;
  assignedTo?: string;
  /** The clinician's written answer to the patient. */
  reply?: {
    body: string;
    author: string;
    sentAt: Date;
  };
  /** Set when the answer included a prescription. */
  issuedPrescriptionId?: string;
};

/* ------------------------------------------------------------------ triage */

export type RedFlag = {
  code: string;
  /** Shown to the clinician, in the language of the console. */
  label: string;
  /** Why this cannot wait, so the banner teaches rather than just alarms. */
  rationale: string;
};

/**
 * Symptom patterns that must not be handled by message.
 *
 * Deliberately keyword-based and deliberately over-inclusive: a false positive
 * costs a clinician ten seconds of reading, and a false negative costs
 * somebody a stroke window. The list is written against how patients in
 * Conakry actually describe these things in French, including the common
 * misspellings, because matching only the clinical term matches nothing that
 * real people type.
 */
const RED_FLAGS: { code: string; label: string; rationale: string; patterns: RegExp }[] = [
  {
    code: 'douleur_thoracique',
    label: 'Douleur thoracique',
    rationale:
      'Un syndrome coronarien ne se distingue pas d’une douleur musculaire par message. Examen immédiat.',
    patterns: /(douleur|mal).{0,20}(poitrine|thorax|thoracique)|serrement.{0,15}poitrine/i,
  },
  {
    code: 'dyspnee',
    label: 'Difficulté à respirer',
    rationale: 'Détresse respiratoire possible : la saturation ne peut pas être évaluée à distance.',
    patterns: /(essouffl|respir).{0,25}(difficil|mal|pas|court)|j.?arrive pas (à|a) respirer|dyspn/i,
  },
  {
    code: 'signes_avc',
    label: 'Signes d’AVC',
    rationale:
      'Bouche déviée, faiblesse d’un côté, trouble de la parole : la thrombolyse a une fenêtre de quelques heures.',
    patterns:
      /(bouche|visage|figure).{0,20}(tombe|d(é|e)vi|tordu)|paralys|(c(ô|o)t(é|e)).{0,15}(faible|bouge pas)|(parle|parole).{0,20}(mal|difficil|trouble)/i,
  },
  {
    code: 'saignement',
    label: 'Saignement abondant',
    rationale: 'Une hémorragie active se prend en charge physiquement, pas par ordonnance.',
    patterns: /(saign|h(é|e)morragi).{0,25}(abondant|beaucoup|arr(ê|e)te pas|continu)|vomi.{0,10}sang/i,
  },
  {
    code: 'grossesse_saignement',
    label: 'Saignement pendant la grossesse',
    rationale: 'Urgence obstétricale possible ; toute automédication est contre-indiquée.',
    patterns: /enceinte.{0,40}(saign|douleur)|(saign|douleur).{0,40}enceinte/i,
  },
  {
    code: 'nourrisson',
    label: 'Nourrisson de moins de 3 mois',
    rationale:
      'La fièvre du nourrisson se bilan-te à l’hôpital ; aucun traitement ne doit être prescrit à distance.',
    patterns: /(b(é|e)b(é|e)|nourrisson|nouveau.?n(é|e)).{0,30}(mois|semaine|jour)|moins de (1|2|3) mois/i,
  },
  {
    code: 'convulsion',
    label: 'Convulsions ou perte de connaissance',
    rationale: 'Neuro-urgence : le patient doit être vu, pas conseillé.',
    patterns: /convuls|crise.{0,15}(épilep|epilep)|perd(u|s)? connaissance|(é|e)vanoui/i,
  },
  {
    code: 'deshydratation_severe',
    label: 'Signes de déshydratation sévère',
    rationale:
      'Diarrhée avec yeux creux ou absence d’urines : réhydratation intraveineuse, pas orale.',
    patterns: /(yeux (creux|enfonc))|(pas|plus).{0,15}(urin|pipi)|(diarrh).{0,30}(sang|glaire)/i,
  },
];

export function detectRedFlags(description: string): RedFlag[] {
  return RED_FLAGS.filter((flag) => flag.patterns.test(description)).map(
    ({ code, label, rationale }) => ({ code, label, rationale }),
  );
}

/**
 * A high fever is not on its own a red flag — most of this inbox will be
 * malaria — but combined with a long duration it stops being something to
 * answer by message.
 */
export function hasFeverConcern(request: ConsultationRequest): boolean {
  return (request.temperatureC ?? 0) >= 39 && request.durationDays >= 3;
}

export function requiresInPersonCare(request: ConsultationRequest): boolean {
  return detectRedFlags(request.description).length > 0 || hasFeverConcern(request);
}
