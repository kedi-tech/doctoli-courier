/**
 * The order lifecycle.
 *
 * The four happy-path statuses in the spec are the ones users talk about, but
 * they are not enough to run the system: a pharmacy that refuses an illegible
 * prescription, a Mobile Money payment that never confirms, and a patient who
 * is not home are all ordinary Tuesday events, not exceptions. They live in
 * the state machine from day one because retrofitting a status later means
 * backfilling every order already in the database.
 */

export const OrderStatus = {
  /** Submitted by the patient, awaiting the pharmacy's quote. */
  EN_ATTENTE: 'EN_ATTENTE',
  /** A quoted line needs the insurer's accord préalable before it can proceed. */
  EN_ATTENTE_ACCORD: 'EN_ATTENTE_ACCORD',
  /** Paid and physically prepared; this is what dispatches a courier. */
  PREPARE: 'PREPARE',
  /** Courier has scanned the label at the pharmacy (checkpoint 1). */
  EN_COURS_DE_LIVRAISON: 'EN_COURS_DE_LIVRAISON',
  /** Courier has scanned the patient's QR at the door (checkpoint 2). */
  LIVRE: 'LIVRE',

  /** Pharmacy refused: illegible, expired, or suspected forgery. */
  REJETEE_PHARMACIE: 'REJETEE_PHARMACIE',
  /** Patient cancelled. Refund depends on how far the order had progressed. */
  ANNULEE_PATIENT: 'ANNULEE_PATIENT',
  /** No pharmacy responded in time, or the quote expired unaccepted. */
  EXPIREE: 'EXPIREE',
  /** Mobile Money declined, or the webhook never confirmed in time. */
  ECHEC_PAIEMENT: 'ECHEC_PAIEMENT',
  /** Patient absent or unreachable at the door. */
  LIVRAISON_ECHOUEE: 'LIVRAISON_ECHOUEE',
  /** Failed delivery closed out: package back at the pharmacy, refund issued. */
  RETOURNEE: 'RETOURNEE',
} as const;

export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];

/**
 * Which statuses may follow which. Anything not listed here is not merely
 * discouraged, it is rejected — the server is the only thing that moves an
 * order, and it moves it through this map or not at all.
 */
const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  EN_ATTENTE: [
    'EN_ATTENTE_ACCORD',
    'PREPARE',
    'REJETEE_PHARMACIE',
    'ANNULEE_PATIENT',
    'EXPIREE',
    'ECHEC_PAIEMENT',
  ],
  EN_ATTENTE_ACCORD: ['EN_ATTENTE', 'REJETEE_PHARMACIE', 'ANNULEE_PATIENT', 'EXPIREE'],
  // A patient can still cancel a prepared order; the refund policy, not the
  // state machine, decides what that costs them.
  PREPARE: ['EN_COURS_DE_LIVRAISON', 'ANNULEE_PATIENT'],
  EN_COURS_DE_LIVRAISON: ['LIVRE', 'LIVRAISON_ECHOUEE'],
  // A failed delivery is not terminal: the courier can re-attempt, or the
  // package goes back to the pharmacy under its own return-custody scan.
  LIVRAISON_ECHOUEE: ['EN_COURS_DE_LIVRAISON', 'RETOURNEE'],

  LIVRE: [],
  REJETEE_PHARMACIE: [],
  ANNULEE_PATIENT: [],
  EXPIREE: [],
  ECHEC_PAIEMENT: [],
  RETOURNEE: [],
} as const;

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/**
 * How the patient gets the medicines: collected at the counter, or brought by
 * a courier. The generic transition table above is the delivery path; pickup
 * is a variant resolved here, so that no code that only knows the generic
 * table (the courier, ops) can ever complete a delivery order without the
 * courier's checkpoints.
 */
export type Fulfilment = 'retrait' | 'livraison';

export function canTransitionFor(f: Fulfilment, from: OrderStatus, to: OrderStatus): boolean {
  if (from === 'PREPARE' && to === 'LIVRE') return f === 'retrait';
  if (from === 'PREPARE' && to === 'EN_COURS_DE_LIVRAISON') return f === 'livraison';
  return canTransition(from, to);
}

/** Terminal statuses close an order for good; nothing follows them. */
export function isTerminal(status: OrderStatus): boolean {
  return TRANSITIONS[status].length === 0;
}

/** Whether the order completed the journey rather than falling out of it. */
export function isSuccessful(status: OrderStatus): boolean {
  return status === OrderStatus.LIVRE;
}

export class InvalidTransitionError extends Error {
  constructor(
    readonly from: OrderStatus,
    readonly to: OrderStatus,
  ) {
    super(`Cannot move an order from ${from} to ${to}`);
    this.name = 'InvalidTransitionError';
  }
}

export function assertTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransition(from, to)) {
    throw new InvalidTransitionError(from, to);
  }
}

export function assertTransitionFor(f: Fulfilment, from: OrderStatus, to: OrderStatus): void {
  if (!canTransitionFor(f, from, to)) {
    throw new InvalidTransitionError(from, to);
  }
}

/*
 * What a status is *called* is not here.
 *
 * A status is a fact about an order; its wording is a fact about the reader,
 * and the reader now picks their own language. The labels live in the `common`
 * dictionary of each language under `@/i18n`, as `orderStatus` and
 * `orderBadge`, keyed by these same constants — so this file never has to know
 * that either word exists.
 */

/**
 * The first tracker milestone, and the only one that is not a status.
 *
 * An order exists *because* the pharmacy received it, so there is no status
 * for "reçue" — it would be true of every order ever created. The tracker
 * still shows it, because the patient's question at minute one is "did it
 * arrive?", and a timeline whose first row is already ticked answers that
 * before they have to ask.
 */
export const RECEIVED_STEP = 'RECUE';

/**
 * The ordered happy-path milestones, for the patient's tracking stepper.
 * Statuses outside this list are off the happy path and the tracker renders
 * them as an interruption rather than advancing the stepper.
 */
export const TRACKER_STEPS = [
  RECEIVED_STEP,
  OrderStatus.EN_ATTENTE,
  OrderStatus.PREPARE,
  OrderStatus.EN_COURS_DE_LIVRAISON,
  OrderStatus.LIVRE,
] as const;

export type TrackerStep = (typeof TRACKER_STEPS)[number];

/**
 * How far along the tracker an order at `status` is, or -1 when it has fallen
 * off the happy path. Never 0: reception is behind every live order, so the
 * first row is always a completed one.
 */
export function trackerIndex(status: OrderStatus): number {
  return (TRACKER_STEPS as readonly string[]).indexOf(status);
}
