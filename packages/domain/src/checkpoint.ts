/**
 * The two QR checkpoints.
 *
 * These are what turn "the app says it was delivered" into something an
 * insurer will pay against, so the rules below are written down once, here,
 * and shared by the courier app and the API.
 *
 * A caveat that matters: **none of the checks in this file are security.**
 * The signature verification, the nonce burn and the status check are all
 * authoritative on the server and only advisory here. The client runs them to
 * fail fast at the door — to say "ce colis n'est pas le vôtre" without a round
 * trip, and to decide whether a scan is worth queueing while offline. A client
 * that trusted its own answer would be trivially patched out of a courier's
 * build.
 */

import type { GeoPoint, PublicOrderId } from './dto';
import { OrderStatus } from './order';

export type Checkpoint = 'pickup' | 'reception';

/**
 * The payload encoded in a QR. It carries the order's anonymous ID and nothing
 * else — someone who photographs a label learns an opaque string, not a
 * patient, not a medicine, not an amount.
 */
export type CheckpointToken = {
  checkpoint: Checkpoint;
  orderId: PublicOrderId;
  /** Server signature. Verified server-side; opaque to the client. */
  signature: string;
  /** Reception tokens only: single-use, burned on the server when scanned. */
  nonce?: string;
  /** Reception tokens only; pickup labels are printed and do not expire. */
  expiresAt?: Date;
};

/**
 * The patient's reception QR rotates on this interval so that a screenshot
 * forwarded to someone else goes stale before it is useful.
 */
export const RECEPTION_TOKEN_TTL_MS = 30_000;

/** How close to the pharmacy a courier must be for checkpoint 1 to count. */
export const PICKUP_GEOFENCE_METRES = 100;

/**
 * Checkpoint 2's radius is a flag threshold, not a gate. Addressing in Conakry
 * is imprecise and pins are often approximate, so a delivery outside this
 * radius is recorded and surfaced to the insurer rather than refused — a hard
 * block would strand honest couriers at real doors.
 */
export const DELIVERY_VARIANCE_FLAG_METRES = 500;

export type ScanAttempt = {
  token: CheckpointToken;
  /** The courier who actually scanned, which must be the assigned one. */
  scannedByCourierId: string;
  location: GeoPoint;
  /**
   * When the scan happened, not when it was sent. An offline scan syncs later
   * but the status transition applies with this timestamp, because this is the
   * moment the package changed hands and the moment the insurer is paying for.
   */
  scannedAt: Date;
};

export type ScanContext = {
  orderId: PublicOrderId;
  status: OrderStatus;
  assignedCourierId?: string;
  /** Pharmacy location for checkpoint 1, delivery pin for checkpoint 2. */
  expectedLocation: GeoPoint;
};

export type ScanRejection =
  | 'wrong_order'
  | 'wrong_checkpoint'
  | 'wrong_status'
  | 'not_assigned_courier'
  | 'token_expired'
  | 'outside_geofence';

export type ScanVerdict =
  | { ok: true; flags: { locationVarianceMetres?: number } }
  | { ok: false; reason: ScanRejection };

/**
 * Great-circle distance in metres. Exact enough at city scale, and cheap
 * enough to run on every frame the camera hands us a barcode.
 */
export function distanceMetres(a: GeoPoint, b: GeoPoint): number {
  const EARTH_RADIUS_M = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;

  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);

  const h =
    Math.sin(dLat / 2) ** 2 + Math.sin(dLon / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);

  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/**
 * Checkpoint 1 — the courier scans the printed label at the pharmacy.
 * This is the legal moment custody transfers: before it the pharmacy is
 * responsible for the package, after it the courier is.
 */
function verifyPickup(attempt: ScanAttempt, context: ScanContext): ScanVerdict {
  if (context.status !== OrderStatus.PREPARE) {
    // Also what stops a label being scanned twice: the second scan finds the
    // order already EN_COURS_DE_LIVRAISON.
    return { ok: false, reason: 'wrong_status' };
  }
  if (attempt.scannedByCourierId !== context.assignedCourierId) {
    return { ok: false, reason: 'not_assigned_courier' };
  }
  if (distanceMetres(attempt.location, context.expectedLocation) > PICKUP_GEOFENCE_METRES) {
    return { ok: false, reason: 'outside_geofence' };
  }
  return { ok: true, flags: {} };
}

/**
 * Checkpoint 2 — the courier scans the rotating QR on the patient's screen.
 * The patient has to be physically present holding their own phone, which is
 * precisely the evidence the insurer needs.
 */
function verifyReception(attempt: ScanAttempt, context: ScanContext): ScanVerdict {
  if (context.status !== OrderStatus.EN_COURS_DE_LIVRAISON) {
    return { ok: false, reason: 'wrong_status' };
  }
  if (attempt.scannedByCourierId !== context.assignedCourierId) {
    return { ok: false, reason: 'not_assigned_courier' };
  }
  // Both times must be the server's before this is called: `expiresAt` derived
  // from when the server issued the token (issuedAt + TTL), and `scannedAt` the
  // server clock for an online scan. For an offline scan the server also checks
  // issuedAt ≤ scannedAt ≤ its own clock first. A client-supplied pair would let
  // a backdated scan pass (BACKEND-REQUIREMENTS §5.4).
  const { expiresAt } = attempt.token;
  if (expiresAt && expiresAt.getTime() <= attempt.scannedAt.getTime()) {
    return { ok: false, reason: 'token_expired' };
  }

  const metres = distanceMetres(attempt.location, context.expectedLocation);
  return {
    ok: true,
    flags: metres > DELIVERY_VARIANCE_FLAG_METRES ? { locationVarianceMetres: metres } : {},
  };
}

export function verifyScan(attempt: ScanAttempt, context: ScanContext): ScanVerdict {
  if (attempt.token.orderId !== context.orderId) {
    return { ok: false, reason: 'wrong_order' };
  }
  return attempt.token.checkpoint === 'pickup'
    ? verifyPickup(attempt, context)
    : verifyReception(attempt, context);
}

/** The status an accepted scan moves the order to. */
export function statusAfterScan(checkpoint: Checkpoint): OrderStatus {
  return checkpoint === 'pickup' ? OrderStatus.EN_COURS_DE_LIVRAISON : OrderStatus.LIVRE;
}

/* ------------------------------------------------------- offline fallback */

/**
 * Network at the door will sometimes be dead, which in Conakry is a design
 * constraint rather than an edge case. Two fallbacks, in order of preference.
 */

/**
 * The patient's app caches a 6-digit code alongside the QR. A courier whose
 * camera or network fails can type it instead. Same token, different transport.
 */
export const RECEPTION_CODE_LENGTH = 6;

export function isWellFormedReceptionCode(code: string): boolean {
  return new RegExp(`^\\d{${RECEPTION_CODE_LENGTH}}$`).test(code);
}

/**
 * A scan captured with no connectivity, held on the courier's device until it
 * can be sent. It keeps its original timestamp and GPS fix so the transition
 * applies as of the moment at the door, not the moment of sync.
 */
export type QueuedScan = ScanAttempt & {
  queuedAt: Date;
  /** Bumped on each failed sync, for backoff and for support triage. */
  syncAttempts: number;
};

export function queueScan(attempt: ScanAttempt): QueuedScan {
  return { ...attempt, queuedAt: new Date(), syncAttempts: 0 };
}

const REJECTION_MESSAGES: Record<ScanRejection, string> = {
  wrong_order: "Ce code ne correspond pas à cette commande.",
  wrong_checkpoint: 'Ce code n’est pas valable à cette étape.',
  wrong_status: 'Cette commande n’est pas à cette étape.',
  not_assigned_courier: 'Cette course est affectée à un autre coursier.',
  token_expired: 'Ce code a expiré. Demandez au client de le régénérer.',
  outside_geofence: 'Vous êtes trop loin de la pharmacie pour scanner.',
};

export function rejectionMessage(reason: ScanRejection): string {
  return REJECTION_MESSAGES[reason];
}

/* ------------------------------------------------------------- reception QR */

const RECEPTION_QR_PREFIX = 'doctoli:reception:';

/**
 * What the patient's reception QR carries: the order id and the 6-digit
 * fallback code, so a courier's scan and a typed code authenticate the same
 * way. Format: `doctoli:reception:<orderId>:<code>`.
 */
export function encodeReceptionQr(orderId: string, code: string): string {
  return `${RECEPTION_QR_PREFIX}${orderId}:${code}`;
}

/** Returns null on any malformed input, including a badly formed code. */
export function parseReceptionQr(raw: string): { orderId: string; code: string } | null {
  if (!raw.startsWith(RECEPTION_QR_PREFIX)) return null;
  const parts = raw.slice(RECEPTION_QR_PREFIX.length).split(':');
  if (parts.length !== 2) return null;
  const [orderId, code] = parts as [string, string];
  if (!orderId || !isWellFormedReceptionCode(code)) return null;
  return { orderId, code };
}
