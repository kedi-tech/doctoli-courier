/**
 * The contract between the app and the Node API.
 *
 * Every method is scoped to one role, and each returns that role's view and
 * only that view. There is no `getOrder(id)` here on purpose: a call that
 * returns "the order" and leaves the caller to decide what to show is exactly
 * how medical fields end up in a courier's network log. The role is a property
 * of the endpoint, not a parameter to it.
 *
 * Auth is not modelled as an argument either — the caller's session decides
 * which of these interfaces it is even allowed to hold. The server re-checks
 * on every call regardless; the split below is what keeps honest code honest.
 */

import type { CatalogueItem, CatalogueItemId } from './catalogue';
import type { Checkpoint, QueuedScan, ScanAttempt, ScanVerdict } from './checkpoint';
import type { ConsultationView, NewConsultationDraft } from './consultation';
import type {
  CourierOrderView,
  DeliveryAddress,
  GeoPoint,
  InsurerClaimView,
  PatientOrderView,
  PaymentMethod,
  PharmacistOrderView,
  PharmacySummary,
  PrescribingClinic,
  PublicOrderId,
} from './dto';
import type { Gnf } from './money';
import type { Fulfilment } from './order';
import type { QuoteLine, QuoteLineId } from './quote';
import type { CounterSession, CounterStatus } from './counter-session';
import type { InsuranceLink, PatientProfile, Session } from './session';

export type Eligibility = {
  active: boolean;
  insurerName: string;
  /** The headline rate, e.g. 8000 bps. Individual lines may differ. */
  defaultCoverageRateBps: number;
  /** Remaining annual ceiling, when the insurer exposes it. */
  remainingCeiling?: Gnf;
};

/**
 * A prescription order. Discriminated on `fulfilment`: a delivery must name
 * the door, a pickup cannot carry an address at all — the handover happens at
 * the pharmacy, and a pharmacy address written into `deliveryAddress` is how a
 * pickup ends up looking like a delivery downstream.
 */
export type NewOrderDraft = NewOrderDraftFields &
  (
    | { fulfilment: Extract<Fulfilment, 'livraison'>; deliveryAddress: DeliveryAddress }
    | { fulfilment: Extract<Fulfilment, 'retrait'>; deliveryAddress?: never }
  );

type NewOrderDraftFields = {
  prescriptionImageUris: string[];
  pharmacyId: string;
  /**
   * Which clinic wrote the prescription. Required once the patient claims
   * coverage — an insurer reimburses against a prescription from an
   * establishment it recognises — and optional otherwise. `requiresClinic` in
   * `@/domain/dto` is the single statement of that rule.
   */
  prescribingClinic?: PrescribingClinic;
  /** How the patient pays their share. Absent means Mobile Money. */
  paymentMethod?: PaymentMethod;
  /** The insured beneficiary the prescription is for, when coverage is claimed. */
  beneficiaryId?: string;
  /**
   * The prescription as the patient confirmed it on the review screen. The
   * server prices and checks these lines (expiry, prescriber, duplicate);
   * the photo alone is evidence, not an order.
   */
  prescription?: SubmittedPrescription;
};

export type SubmittedPrescription = {
  prescriberName: string;
  prescriberEstablishmentId?: string;
  issuedAt: Date;
  lines: { catalogueItemId?: CatalogueItemId; name: string; quantity: number; dosage?: string }[];
};

/**
 * A basket the patient built themselves from the catalogue.
 *
 * Deliberately a different type from `NewOrderDraft` rather than a variant of
 * it: there is no prescription, no clinic and no insurer here, and modelling
 * it as "an order with the prescription fields empty" is how a covered claim
 * eventually gets built out of a self-service basket.
 */
export type DirectOrderDraft = {
  pharmacyId: string;
  deliveryAddress: DeliveryAddress;
  items: { catalogueItemId: CatalogueItemId; quantity: number }[];
};

export type MobileMoneyProvider = 'orange_money' | 'mtn_momo';

export type PaymentIntent = {
  reference: string;
  amount: Gnf;
  provider: MobileMoneyProvider;
  /**
   * The aggregator confirms out of band via webhook, so the app polls or
   * listens rather than trusting whatever the handset says. `pending` here
   * means "the USSD prompt is on the patient's phone", not "it worked".
   */
  status: 'pending' | 'confirmed' | 'failed';
};

/**
 * A pending SMS challenge. The code itself never crosses this boundary — the
 * server holds it and the app only ever sends back what the patient typed.
 */
export type OtpChallenge = {
  challengeId: string;
  expiresAt: Date;
  /** Rate-limits resends; the UI counts down against it. */
  canResendAt: Date;
};

export type OtpResult =
  | { ok: true; session: Session }
  | { ok: false; reason: 'invalid_code' | 'expired' | 'too_many_attempts' };

/**
 * Phone-first auth. There is no email and no password anywhere in this
 * interface: most patients in Conakry have neither, and a password is one more
 * thing to lose. Possession of the SIM is the credential.
 */
export interface PatientAuthApi {
  requestOtp(phone: string): Promise<OtpChallenge>;
  verifyOtp(challengeId: string, code: string): Promise<OtpResult>;
  /**
   * Records the explicit health-data consent with a timestamp and advances
   * the session from `consent`. Resumes a legacy session where it left off.
   */
  recordConsent(): Promise<Session>;
  /** Advances the session from `profile` to `insurance`. Patients only. */
  completeProfile(profile: PatientProfile): Promise<Session>;
  /**
   * Stores the enrolled member's `InsuranceLink` on the session (kept for the
   * order screens) and finishes onboarding. The rights check runs afterwards.
   */
  attachInsurance(insurance: InsuranceLink): Promise<Session>;
  /**
   * Finishes onboarding with no policy attached.
   *
   * Plenty of patients in Conakry are uninsured, and the ones who are insured
   * often cannot find their card at signup. Blocking the app on a policy
   * number would turn a delivery service into an insurance product. An
   * uninsured patient pays the full price and can link a policy later.
   */
  skipInsurance(): Promise<Session>;
  /** Restores a persisted session on cold start. Null when signed out. */
  restoreSession(): Promise<Session | null>;
  signOut(): Promise<void>;
}

export interface PatientApi {
  checkEligibility(policyNumber: string, memberNumber: string): Promise<Eligibility>;
  listNearbyPharmacies(near: GeoPoint): Promise<PharmacySummary[]>;
  /** The clinics whose prescriptions insurers here recognise. */
  listClinics(): Promise<PrescribingClinic[]>;
  submitOrder(draft: NewOrderDraft): Promise<PatientOrderView>;

  /**
   * What a pharmacy near the patient stocks, with today's prices.
   *
   * Returns everything, including prescription-only medicines, because a
   * patient looking up "amoxicilline" deserves to be told it needs a
   * prescription rather than to be shown nothing and conclude the app is
   * broken. What may actually be *ordered* is decided by
   * `assertDirectOrderable`, not by hiding rows.
   */
  listCatalogue(pharmacyId: string): Promise<CatalogueItem[]>;
  submitDirectOrder(draft: DirectOrderDraft): Promise<PatientOrderView>;

  requestConsultation(draft: NewConsultationDraft): Promise<ConsultationView>;
  listConsultations(): Promise<ConsultationView[]>;
  getConsultation(id: string): Promise<ConsultationView>;
  /**
   * Sends a prescription the clinic issued straight to a pharmacy, without the
   * patient having to photograph a document they never held on paper.
   */
  orderFromPrescription(
    consultationId: string,
    pharmacyId: string,
    deliveryAddress: DeliveryAddress,
  ): Promise<PatientOrderView>;
  listOrders(): Promise<PatientOrderView[]>;
  getOrder(id: PublicOrderId): Promise<PatientOrderView>;
  /** Refusing a single non-covered line and approving the rest. */
  refuseLine(id: PublicOrderId, lineId: QuoteLineId): Promise<PatientOrderView>;
  approveQuote(id: PublicOrderId): Promise<PatientOrderView>;
  payCoPay(
    id: PublicOrderId,
    provider: MobileMoneyProvider,
    walletNumber: string,
  ): Promise<PaymentIntent>;
  getPaymentStatus(reference: string): Promise<PaymentIntent>;
  cancelOrder(id: PublicOrderId): Promise<PatientOrderView>;
  /**
   * Mints a short-lived reception token. Called on a timer while the QR is on
   * screen, and returns the 6-digit fallback code alongside it so the courier
   * has something to type when the network is dead.
   */
  requestReceptionToken(
    id: PublicOrderId,
  ): Promise<{ qrPayload: string; receptionCode: string; expiresAt: Date }>;
}

/**
 * A code is only ever sent to a number that already has a counter behind it.
 * The refusal is a first-class result rather than a thrown error because the
 * phone screen has to say *why*: the pharmacist has to know the number is not
 * enrolled, not that the SMS failed.
 */
export type OtpRequestResult =
  | { ok: true; challenge: OtpChallenge }
  | { ok: false; reason: 'unknown_account' | 'account_suspended' };

export type CounterOtpResult =
  | { ok: true; session: CounterSession }
  | { ok: false; reason: 'invalid_code' | 'expired' | 'too_many_attempts' };

/**
 * Phone-first sign-in, as in the patient app: possession of the SIM is the
 * credential. There is no registration call — an officine is enrolled by
 * DÔCTÔLI against its licence, and the session comes back with the pharmacy
 * profile already on it.
 */
export interface CounterAuthApi {
  requestOtp(phone: string): Promise<OtpRequestResult>;
  verifyOtp(challengeId: string, code: string): Promise<CounterOtpResult>;
  restoreSession(): Promise<CounterSession | null>;
  signOut(): Promise<void>;
}

/** The verdict on a courier handover scan (checkpoint 1). */
export type HandoverResult =
  | { ok: true; order: PharmacistOrderView }
  /** `retrait_order`: a pickup order never leaves with a courier. */
  | { ok: false; reason: 'unknown_code' | 'wrong_order' | 'not_prepared' | 'retrait_order' };

export interface PharmacistApi {
  listQueue(): Promise<PharmacistOrderView[]>;
  getOrder(id: PublicOrderId): Promise<PharmacistOrderView>;

  /** Writes to the audit trail: who opened which prescription image, and when. */
  recordPrescriptionView(id: PublicOrderId): Promise<void>;

  saveQuoteLines(id: PublicOrderId, lines: QuoteLine[]): Promise<PharmacistOrderView>;
  sendQuote(id: PublicOrderId): Promise<PharmacistOrderView>;

  /**
   * Confirms a direct basket. Separate from `sendQuote` because the rules
   * differ: every line is re-checked against the catalogue's dispensing class,
   * and nothing on a list may be confirmed without a prescription.
   */
  confirmDirectOrder(id: PublicOrderId, lines: QuoteLine[]): Promise<PharmacistOrderView>;

  rejectOrder(id: PublicOrderId, reason: string): Promise<PharmacistOrderView>;

  /** Asks the prescribing clinic to confirm it issued this prescription. */
  requestAttestation(id: PublicOrderId): Promise<PharmacistOrderView>;

  /** Marks the sealed bag ready, which is what dispatches a courier. */
  markPrepared(id: PublicOrderId): Promise<PharmacistOrderView>;

  /**
   * Checkpoint 1: the courier's code is checked at the counter before the bag
   * leaves. Scanning is the pharmacy's protection as much as the patient's —
   * it is what makes "I never received it" answerable.
   */
  handOverToCourier(id: PublicOrderId, courierCode: string): Promise<HandoverResult>;

  listCatalogue(): Promise<CatalogueItem[]>;
  setStock(id: CatalogueItemId, inStock: boolean): Promise<CatalogueItem[]>;
  setPrice(id: CatalogueItemId, unitPrice: Gnf): Promise<CatalogueItem[]>;

  setCounterStatus(status: CounterStatus): Promise<void>;
  getCounterStatus(): Promise<CounterStatus>;
}

export interface CourierApi {
  goOnline(at: GeoPoint): Promise<void>;
  goOffline(): Promise<void>;
  listOffers(): Promise<CourierOrderView[]>;
  acceptOffer(id: PublicOrderId): Promise<CourierOrderView>;
  declineOffer(id: PublicOrderId): Promise<void>;
  /**
   * Submits a checkpoint scan. Returns the server's verdict — the client's own
   * pre-flight check in `verifyScan` is only there to fail fast at the door.
   */
  submitScan(checkpoint: Checkpoint, attempt: ScanAttempt): Promise<ScanVerdict>;
  /** Flushes scans captured with no connectivity, original timestamps intact. */
  syncQueuedScans(scans: QueuedScan[]): Promise<ScanVerdict[]>;
  reportArrival(id: PublicOrderId): Promise<void>;
  reportFailedDelivery(id: PublicOrderId, reason: string): Promise<CourierOrderView>;
  getWalletBalance(): Promise<Gnf>;
  /**
   * Pays out the balance. `expected` is the amount the courier confirmed on
   * screen; the server refuses when the balance has moved since, so the
   * courier is never paid a figure they did not see.
   */
  requestPayout(expected: Gnf): Promise<{ reference: string; amount: Gnf }>;
}

export interface InsurerApi {
  listPendingAuthorisations(): Promise<InsurerClaimView[]>;
  decideAuthorisation(
    id: PublicOrderId,
    lineId: QuoteLineId,
    decision: { approved: boolean; reason?: string; authorisationNumber?: string },
  ): Promise<void>;
  listClaims(status?: InsurerClaimView['claimStatus']): Promise<InsurerClaimView[]>;
  decideClaim(
    id: PublicOrderId,
    decision: { approved: boolean; amount?: Gnf; rejectionCode?: string },
  ): Promise<InsurerClaimView>;
  /**
   * Settles everything validated for one payee in one bordereau. A payee is a
   * pharmacy (its validated invoices, each with proof of delivery) or an
   * establishment (its validated care vouchers); `payeeId` is that
   * pharmacy's or establishment's id.
   */
  generateReimbursementBatch(payeeId: string): Promise<{ reference: string; total: Gnf }>;
}
