/**
 * The courier mock's database.
 *
 * For now this mock is the server, and it also stands in for the two other
 * sides a courier meets: the pharmacy (orders arrive here already `PREPARE`,
 * with a printed label) and the patient (each order carries the 6-digit
 * reception code their phone would show).
 *
 * Like the pharmacy mock, this is the one place a whole order exists. The
 * projections at the bottom build the courier's views as *new, smaller*
 * objects — an offer never carries a dropoff key at all, rather than carrying
 * one set to undefined.
 *
 * Pure TypeScript, no React Native import: the tests run it under Node, and
 * the clock is injected so they control time without real timers.
 */

import { distanceMetres } from '@doctoli/domain/checkpoint';
import {
  publicOrderId,
  type CourierDeliveryView,
  type CourierMissionOffer,
  type CourierOrderView,
  type CourierPickupView,
  type DeliveryAddress,
  type PharmacySummary,
  type ProofOfDelivery,
  type PublicOrderId,
} from '@doctoli/domain/dto';
import { gnf, type Gnf } from '@doctoli/domain/money';
import { assertTransition, OrderStatus } from '@doctoli/domain/order';

import type { FailureReason } from '../../lib/failure-reasons';

/** How long an offer stays open to couriers before it is re-dispatched. */
export const OFFER_TTL_MS = 90_000;

/* ------------------------------------------------------------------ seed */

export const PHARMACIES: PharmacySummary[] = [
  {
    // Same id, name and place as the patient network seed and the pharmacy app.
    id: 'est-pha-kaloum',
    name: 'Pharmacie Démo du Port',
    location: { latitude: 9.5142, longitude: -13.7061 },
    addressDescription: 'Boulevard du Commerce, Kaloum',
  },
  {
    id: 'ph-ratoma',
    name: 'Pharmacie Ratoma',
    location: { latitude: 9.5951, longitude: -13.6412 },
    addressDescription: 'Route Le Prince, Ratoma',
  },
];

export type CourierAccount = {
  id: string;
  fullName: string;
  initials: string;
  phone: string;
  /** What the pharmacist scans or types at the handover. Matches the pharmacy mock. */
  badgeCode: string;
};

export const COURIERS: CourierAccount[] = [
  {
    id: 'crs-keita',
    fullName: 'Sekou Keita',
    initials: 'SK',
    phone: '620114477',
    badgeCode: 'CRS-4412',
  },
  {
    id: 'crs-diallo',
    fullName: 'Aliou Diallo',
    initials: 'AlD',
    phone: '628225588',
    badgeCode: 'CRS-8890',
  },
];

type Dropoff = CourierDeliveryView['dropoff'];

type SeedOrder = {
  id: string;
  pharmacyId: string;
  deliveryZone: string;
  courierFee: number;
  dropoff: Dropoff;
  receptionCode: string;
};

const SEED: SeedOrder[] = [
  {
    id: 'DOC-5101',
    pharmacyId: 'est-pha-kaloum',
    deliveryZone: 'Kaloum',
    courierFee: 10_000,
    dropoff: {
      description: 'Kaloum, Boulbinet, immeuble bleu face à la boulangerie, 2e étage',
      pin: { latitude: 9.5155, longitude: -13.7058 },
      arrivalNote: 'Appeler en arrivant, le portail est bleu.',
      patientFirstName: 'Ibrahim',
      proxyPhone: '+224 600 10 51 01',
    },
    receptionCode: '482193',
  },
  {
    id: 'DOC-5102',
    pharmacyId: 'est-pha-kaloum',
    deliveryZone: 'Matoto',
    courierFee: 20_000,
    dropoff: {
      description: 'Matoto, marché de Matoto, derrière la station, maison crème',
      pin: { latitude: 9.5869, longitude: -13.6156 },
      patientFirstName: 'Mamadou Saliou',
      proxyPhone: '+224 600 10 51 02',
    },
    receptionCode: '615027',
  },
  {
    id: 'DOC-5103',
    pharmacyId: 'ph-ratoma',
    deliveryZone: 'Ratoma',
    courierFee: 15_000,
    dropoff: {
      description: 'Ratoma, Kipé, rue du centre émetteur, villa n° 12',
      pin: { latitude: 9.6012, longitude: -13.6493 },
      arrivalNote: 'Sonner deux fois.',
      patientFirstName: 'Ansoumane',
      proxyPhone: '+224 600 10 51 03',
    },
    receptionCode: '903356',
  },
];

/* ---------------------------------------------------------------- records */

/** The full internal order, as far as delivery is concerned. Never leaves un-projected. */
export type CourierOrderRecord = {
  id: PublicOrderId;
  status: OrderStatus;
  pharmacy: PharmacySummary;
  deliveryZone: string;
  approximateDistanceKm: number;
  courierFee: Gnf;
  offerExpiresAt: Date;
  dropoff: Dropoff;
  /** The first code the patient's phone shows once the bag is on its way. */
  receptionCode: string;
  /**
   * The live reception token, issued by the server when the order enters
   * EN_COURS_DE_LIVRAISON and rotated by the patient's phone. `issuedAt` is
   * the server's clock: the TTL is judged against it, never against an expiry
   * the client sends.
   */
  receptionToken?: { code: string; issuedAt: number };
  assignedCourierId?: string;
  acceptedAt?: Date;
  pickedUpAt?: Date;
  arrivedAt?: Date;
  failure?: { reason: FailureReason; at: Date };
  proof?: ProofOfDelivery;
};

type CourierState = {
  online: boolean;
  location?: { latitude: number; longitude: number };
  declined: Set<PublicOrderId>;
  balance: Gnf;
};

export type MockStore = ReturnType<typeof createMockStore>;

/** The printed label's QR payload; the pharmacy app prints exactly this. */
export function pickupLabelPayload(id: PublicOrderId | string): string {
  return `doctoli:pickup:${id}`;
}

/** A deterministic next 6-digit code, always different from the last one. */
function rotateCode(previous: string): string {
  const next = (Number(previous) * 7_919 + 104_729) % 1_000_000;
  const code = String(next).padStart(6, '0');
  return code === previous ? String((next + 1) % 1_000_000).padStart(6, '0') : code;
}

export function createMockStore(options: { now?: () => number } = {}) {
  const now = options.now ?? (() => Date.now());
  const seededAt = now();

  const orders = new Map<PublicOrderId, CourierOrderRecord>();
  const couriers = new Map<string, CourierState>();
  const subscribers = new Set<() => void>();
  let currentCourierId: string | null = null;
  let payoutSequence = 0;

  for (const seed of SEED) {
    const pharmacy = PHARMACIES.find((p) => p.id === seed.pharmacyId);
    if (!pharmacy) throw new Error(`Unknown pharmacy ${seed.pharmacyId}`);
    const km = distanceMetres(pharmacy.location, seed.dropoff.pin) / 1000;
    const id = publicOrderId(seed.id);
    orders.set(id, {
      id,
      status: OrderStatus.PREPARE,
      pharmacy,
      deliveryZone: seed.deliveryZone,
      approximateDistanceKm: Math.round(km * 10) / 10,
      courierFee: gnf(seed.courierFee),
      offerExpiresAt: new Date(seededAt + OFFER_TTL_MS),
      dropoff: seed.dropoff,
      receptionCode: seed.receptionCode,
    });
  }
  for (const account of COURIERS) {
    couriers.set(account.id, { online: false, declined: new Set(), balance: gnf(0) });
  }

  function notify(): void {
    subscribers.forEach((fn) => fn());
  }

  return {
    now,

    subscribe(fn: () => void): () => void {
      subscribers.add(fn);
      return () => {
        subscribers.delete(fn);
      };
    },
    notify,

    /* -- session */
    findCourierByPhone(phone: string): CourierAccount | undefined {
      return COURIERS.find((c) => c.phone === phone);
    },
    findCourier(id: string): CourierAccount | undefined {
      return COURIERS.find((c) => c.id === id);
    },
    setCurrentCourier(id: string | null): void {
      currentCourierId = id;
      notify();
    },
    currentCourier(): CourierAccount | null {
      return currentCourierId ? (COURIERS.find((c) => c.id === currentCourierId) ?? null) : null;
    },
    courierState(id: string): CourierState {
      const state = couriers.get(id);
      if (!state) throw new Error(`Unknown courier ${id}`);
      return state;
    },

    /* -- orders */
    findOrder(id: PublicOrderId): CourierOrderRecord | undefined {
      return orders.get(id);
    },
    allOrders(): CourierOrderRecord[] {
      return [...orders.values()];
    },
    /** Changes anything but the status, which only `transition` may move. */
    updateOrder(
      id: PublicOrderId,
      fn: (r: CourierOrderRecord) => Omit<CourierOrderRecord, 'status'>,
    ): CourierOrderRecord {
      const record = orders.get(id);
      if (!record) throw new Error(`Unknown order ${id}`);
      const updated: CourierOrderRecord = { ...fn(record), status: record.status };
      orders.set(id, updated);
      notify();
      return updated;
    },
    /** Moves an order through the shared state machine, or throws. */
    transition(id: PublicOrderId, to: OrderStatus, patch: Partial<Omit<CourierOrderRecord, 'status'>> = {}) {
      const record = orders.get(id);
      if (!record) throw new Error(`Unknown order ${id}`);
      assertTransition(record.status, to);
      const updated = { ...record, ...patch, status: to };
      orders.set(id, updated);
      notify();
      return updated;
    },

    /* -- wallet */
    credit(courierId: string, amount: Gnf): void {
      const state = couriers.get(courierId);
      if (!state) throw new Error(`Unknown courier ${courierId}`);
      state.balance = gnf(state.balance + amount);
      notify();
    },
    /** Issues (or rotates) the order's reception token at `now()`. */
    issueReceptionToken(id: PublicOrderId): { code: string; issuedAt: number } {
      const record = orders.get(id);
      if (!record) throw new Error(`Unknown order ${id}`);
      const previous = record.receptionToken?.code;
      const code = previous === undefined ? record.receptionCode : rotateCode(previous);
      const token = { code, issuedAt: now() };
      orders.set(id, { ...record, receptionToken: token });
      notify();
      return token;
    },

    nextPayoutReference(): string {
      payoutSequence += 1;
      return `PAY-${String(payoutSequence).padStart(5, '0')}`;
    },
  };
}

/* ------------------------------------------------------- role projection */

export function toOffer(record: CourierOrderRecord): CourierMissionOffer {
  return {
    role: 'courier',
    stage: 'offered',
    id: record.id,
    pharmacy: record.pharmacy,
    deliveryZone: record.deliveryZone,
    approximateDistanceKm: record.approximateDistanceKm,
    courierFee: record.courierFee,
    offerExpiresAt: record.offerExpiresAt,
  };
}

/**
 * The courier's view of an accepted mission. The dropoff exists on the
 * result only once the pickup scan has moved the order past `PREPARE`.
 */
export function toMissionView(record: CourierOrderRecord): CourierOrderView {
  if (record.status === OrderStatus.PREPARE) {
    const pickup: CourierPickupView = {
      role: 'courier',
      stage: 'pickup',
      id: record.id,
      status: OrderStatus.PREPARE,
      pharmacy: record.pharmacy,
      deliveryZone: record.deliveryZone,
      courierFee: record.courierFee,
    };
    return pickup;
  }
  if (
    record.status === OrderStatus.EN_COURS_DE_LIVRAISON ||
    record.status === OrderStatus.LIVRAISON_ECHOUEE
  ) {
    const dropoff: DeliveryAddress & Dropoff = { ...record.dropoff };
    const delivery: CourierDeliveryView = {
      role: 'courier',
      stage: 'delivery',
      id: record.id,
      status: record.status,
      pharmacy: record.pharmacy,
      courierFee: record.courierFee,
      dropoff,
    };
    return delivery;
  }
  // Delivered or closed: the address is no longer the courier's business.
  throw new Error(`Order ${record.id} is no longer an open mission`);
}
