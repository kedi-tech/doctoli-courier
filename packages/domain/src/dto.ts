/**
 * Role-scoped views of an order.
 *
 * The rule from the spec is that the courier's payload is not the pharmacist's
 * payload with fields hidden — it is a genuinely different, smaller object. So
 * there is deliberately **no** `Order` type in this file for a client to ask
 * for and then narrow. The only things that exist are the four role views, and
 * a courier build has no type it could even name that carries a medicine.
 *
 * That makes the privacy rule a property of the contract rather than a habit
 * of the UI. A React Native bundle can be inspected and its network log read,
 * so a field the courier's app never receives is the only field a courier
 * genuinely cannot see.
 */

import type { CatalogueItemId, DispensingClass } from './catalogue';
import type { Gnf } from './money';
import type { Fulfilment, OrderStatus } from './order';
import type { FormularyEntry } from './pre-authorisation';
import type { Quote, QuoteTotals } from './quote';

export type Role = 'patient' | 'pharmacist' | 'courier' | 'insurer';

/**
 * The anonymous public identifier, e.g. `DOC-4417`. Every role sees this and
 * it is the only identifier that appears on the printed label, in a push
 * notification, or in a courier's mission list.
 */
export type PublicOrderId = string & { readonly __brand: 'PublicOrderId' };

export function publicOrderId(value: string): PublicOrderId {
  return value as PublicOrderId;
}

export type GeoPoint = { latitude: number; longitude: number };

export type DeliveryAddress = {
  /**
   * Free-text landmarks, e.g. "Kaloum, immeuble X, 3e étage". Street
   * addressing in Conakry is unreliable, so this — not the pin — is what
   * actually gets a courier to the door.
   */
  description: string;
  pin: GeoPoint;
  /** "Call when you arrive, gate is blue". */
  arrivalNote?: string;
};

export type PharmacySummary = {
  id: string;
  name: string;
  /** Where the courier collects, and the geofence checkpoint 1 is validated against. */
  location: GeoPoint;
  addressDescription: string;
};

/**
 * How the order was raised.
 *
 * A patient reaches a pharmacy two ways: by photographing a prescription, or
 * by looking a medicine up themselves. They are not two entry points to one
 * flow — insurance applies to the first and never to the second, and the
 * catalogue path may only sell what is legal to sell without a prescription.
 * Making that a field on the order rather than an inference from "are there
 * images?" is what lets both the pharmacy and the insurer treat them
 * differently without guessing.
 */
export const OrderKind = {
  ORDONNANCE: 'ordonnance',
  /** Patient picked from the catalogue. Always paid in full. */
  DIRECT: 'direct',
} as const;

export type OrderKind = (typeof OrderKind)[keyof typeof OrderKind];

/**
 * The clinic named on a prescription.
 *
 * On the insured path this is what the claim hangs on: an insurer reimburses
 * against a prescription from an establishment it recognises, and the clinic
 * is asked to confirm it issued the document. `requiresClinic` states the rule
 * once so the app, the pharmacy and the server all answer it the same way.
 */
export type PrescribingClinic = {
  id: string;
  name: string;
  /** What the patient typed when their clinic is not in the directory. */
  freeTextName?: string;
  prescriberName?: string;
  prescribedOn?: Date;
};

/**
 * Whether the clinic has confirmed it issued this prescription.
 *
 * The pharmacy asks, the clinic answers in its own console. It is deliberately
 * not blocking: a clinic that is closed on Sunday must not strand a patient
 * who needs their medicine today, so an unconfirmed prescription can still be
 * dispensed — the insurer simply carries the risk on the claim rather than the
 * patient carrying the delay.
 */
export const AttestationStatus = {
  /** Uninsured order; nobody needs to attest anything. */
  NON_REQUISE: 'non_requise',
  EN_ATTENTE: 'en_attente',
  CONFIRMEE: 'confirmee',
  /** The clinic says it did not issue this. A hard stop on the insured path. */
  REFUSEE: 'refusee',
} as const;

export type AttestationStatus = (typeof AttestationStatus)[keyof typeof AttestationStatus];

export type ClinicAttestation = {
  status: AttestationStatus;
  requestedAt?: Date;
  decidedAt?: Date;
  /** The clinician who answered, for the audit trail. */
  decidedBy?: string;
  reason?: string;
};

export function requiresClinic(kind: OrderKind, coverageRateBps: number): boolean {
  return kind === OrderKind.ORDONNANCE && coverageRateBps > 0;
}

/** One line of a direct order, as the patient submitted it. */
export type RequestedItem = {
  catalogueItemId: CatalogueItemId;
  label: string;
  quantity: number;
  /** What the patient was shown when they added it; the counter re-confirms. */
  indicativeUnitPrice: Gnf;
  dispensingClass: DispensingClass;
};

/* ------------------------------------------------------------------ patient */

/**
 * A status change and the moment it happened.
 *
 * The server records one of these per transition, and hands the list to the
 * patient rather than only the current status — "en livraison" answers where
 * the order is, "en livraison depuis 14:32" answers whether anything is wrong.
 */
export type OrderEvent = {
  status: OrderStatus;
  at: Date;
};

/** How the patient settles their share: by Mobile Money, or in cash at handover. */
export type PaymentMethod = 'mobile_money' | 'especes';

/**
 * Where the order goes, by fulfilment: a delivery carries the door, a pickup
 * carries no address at all (the handover happens at the pharmacy, whose
 * address is on `pharmacy`).
 */
export type PatientOrderDestination =
  | { fulfilment: Extract<Fulfilment, 'livraison'>; deliveryAddress: DeliveryAddress }
  | { fulfilment: Extract<Fulfilment, 'retrait'>; deliveryAddress?: never };

export type PatientOrderView = PatientOrderDestination & {
  role: 'patient';
  id: PublicOrderId;
  kind: OrderKind;
  /** Absent for retrait. */
  deliveryFee?: Gnf;
  /**
   * How the patient chose to pay their share. Absent means Mobile Money (the
   * only method before it was a choice); 'especes' is paid at handover, so the
   * app shows no Mobile Money step.
   */
  paymentMethod?: PaymentMethod;
  status: OrderStatus;
  createdAt: Date;
  /** Every status this order has been through, oldest first. */
  timeline: OrderEvent[];
  pharmacy: PharmacySummary;
  prescriptionImageUris: string[];
  /** Present on the prescription path; required when coverage is claimed. */
  prescribingClinic?: PrescribingClinic;
  /** Present on the direct path — what the patient put in their basket. */
  requestedItems?: RequestedItem[];
  quote?: Quote;
  totals?: QuoteTotals;
  /**
   * The patient's own Mobile Money payment. `confirmedAt` is absent while the
   * aggregator's webhook is still outstanding — the app must treat that state
   * as "not paid" for anything that matters, and as "already asked" for
   * anything that would invite a second payment.
   */
  payment?: { reference: string; amount: Gnf; confirmedAt?: Date };
  /** Populated once a courier is assigned; first name and photo only. */
  courier?: { firstName: string; photoUri?: string; vehicle: string };
};

/* --------------------------------------------------------------- pharmacist */

export type PharmacistOrderView = {
  role: 'pharmacist';
  id: PublicOrderId;
  kind: OrderKind;
  fulfilment: Fulfilment;
  status: OrderStatus;
  createdAt: Date;

  /** Empty on a direct order — there is no prescription to read. */
  prescriptionImageUris: string[];
  /** Present on the insured prescription path. */
  prescribingClinic?: PrescribingClinic;
  attestation: ClinicAttestation;

  /** Present on a direct order — what the patient put in their basket. */
  requestedItems?: RequestedItem[];

  patient: {
    fullName: string;
    dateOfBirth: Date;
    phone: string;
    insurer: string;
    policyNumber: string;
    memberNumber: string;
    /** The snapshot taken at submission; zero when uninsured or direct. */
    coverageRateBps: number;
    /**
     * What was left of the member's annual ceiling at submission; zero when
     * uninsured. The quote and the invoice are both capped by it.
     */
    remainingCeiling: Gnf;
  };

  /**
   * The insurer's formulary, snapshotted at submission. A line picked from the
   * catalogue takes its rate from here; empty when uninsured or direct.
   */
  formulary: FormularyEntry[];

  quote?: Quote;
  totals?: QuoteTotals;
  /** Counts down the pharmacy's window before the order re-routes. */
  respondBy?: Date;

  /**
   * Absent by design — the counter never learns where the package goes.
   */
  deliveryAddress?: never;
};

export function isInsured(view: PharmacistOrderView): boolean {
  return view.patient.coverageRateBps > 0;
}

/* ------------------------------------------------------------------ courier */

/**
 * What a courier is told before checkpoint 1: enough to decide whether to
 * accept the mission and to reach the pharmacy, and nothing else. No patient,
 * no medicine, no amounts — the fee they earn is the only number here.
 */
export type CourierMissionOffer = {
  role: 'courier';
  stage: 'offered';
  id: PublicOrderId;
  pharmacy: PharmacySummary;
  /** A coarse zone name, e.g. "Kaloum" — never the address. */
  deliveryZone: string;
  approximateDistanceKm: number;
  courierFee: Gnf;
  offerExpiresAt: Date;
};

/** Accepted, but the package is not yet in the courier's hands. */
export type CourierPickupView = {
  role: 'courier';
  stage: 'pickup';
  id: PublicOrderId;
  status: Extract<OrderStatus, 'PREPARE'>;
  pharmacy: PharmacySummary;
  deliveryZone: string;
  courierFee: Gnf;
  /**
   * Absent until checkpoint 1. This is the gate from §C expressed as a type:
   * the dropoff is not hidden from this view, it does not exist on it.
   */
  dropoff?: never;
};

/** After checkpoint 1: the dropoff unlocks, and only for the assigned courier. */
export type CourierDeliveryView = {
  role: 'courier';
  stage: 'delivery';
  id: PublicOrderId;
  status: Extract<OrderStatus, 'EN_COURS_DE_LIVRAISON' | 'LIVRAISON_ECHOUEE'>;
  pharmacy: PharmacySummary;
  courierFee: Gnf;
  dropoff: DeliveryAddress & {
    /** First name only — enough to greet someone, not to identify them. */
    patientFirstName: string;
    /**
     * A masked proxy number routed through the platform, so neither party
     * keeps the other's real one after the delivery.
     */
    proxyPhone: string;
  };
};

export type CourierOrderView = CourierMissionOffer | CourierPickupView | CourierDeliveryView;

export function hasDropoff(view: CourierOrderView): view is CourierDeliveryView {
  return view.stage === 'delivery';
}

/* ------------------------------------------------------------------ insurer */

/**
 * The claim bundle. The proof of delivery is the part that makes this hard to
 * fake and is why the insurer pays against it: a timestamp, a GPS fix and a
 * courier ID from a scan that only happens when the patient is physically
 * present holding their own phone.
 */
export type ProofOfDelivery = {
  scannedAt: Date;
  location: GeoPoint;
  courierId: string;
  /** True when the scan was captured offline and synced later. */
  capturedOffline: boolean;
  /**
   * Set when the GPS fix was further from the registered address than
   * expected. Flagged rather than blocked — addressing in Conakry is
   * imprecise and a hard block would strand honest deliveries.
   */
  locationVariance?: { metres: number };
};

export type ClaimStatus = 'a_soumettre' | 'soumise' | 'validee' | 'rejetee' | 'payee';

export type InsurerClaimView = {
  role: 'insurer';
  id: PublicOrderId;
  claimStatus: ClaimStatus;
  pharmacy: PharmacySummary;
  prescriptionImageUris: string[];
  dispensedLines: Quote['lines'];
  amountClaimed: Gnf;
  member: { fullName: string; policyNumber: string; memberNumber: string };
  /**
   * Absent by design: the insurer reimburses against proof of delivery, and
   * has no need for the patient's phone number or their street address.
   */
  patientPhone?: never;
  deliveryAddress?: never;
  patientPaymentProof: { reference: string; amount: Gnf; confirmedAt: Date };
  proofOfDelivery: ProofOfDelivery;
  /** Set once the claim is settled in a bordereau. */
  reimbursementBatch?: { reference: string; paidAt: Date };
};

/** Every role view, keyed by role, for generically-typed API helpers. */
export type OrderViewByRole = {
  patient: PatientOrderView;
  pharmacist: PharmacistOrderView;
  courier: CourierOrderView;
  insurer: InsurerClaimView;
};
