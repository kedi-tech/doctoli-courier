/**
 * Backend JSON → the courier's domain types. Pure, no react-native import.
 *
 * The courier views were not observable when this was written (no courier
 * login yet). They are read from FRONTEND-API §4.4/§5.4 and `dto.ts`, field by
 * field, defensively. The scan verdict is the one shape the doc spells out.
 */

import { DELIVERY_VARIANCE_FLAG_METRES, type ScanRejection, type ScanVerdict } from '@doctoli/domain/checkpoint';
import { publicOrderId, type CourierOrderView, type PharmacySummary } from '@doctoli/domain/dto';
import { gnf } from '@doctoli/domain/money';

import type { CompletedMission } from '../contract';

type Loose = Record<string, unknown>;

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const obj = (v: unknown): Loose | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Loose) : undefined);
const int = (v: unknown) => Math.max(0, Math.round(num(v) ?? 0));

export function toDate(v: unknown): Date | undefined {
  if (v instanceof Date) return v;
  if (typeof v !== 'string' || !v) return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

function point(v: unknown) {
  const p = obj(v) ?? {};
  return { latitude: num(p.lat) ?? num(p.latitude) ?? 0, longitude: num(p.lng) ?? num(p.longitude) ?? 0 };
}

function toPharmacy(raw: unknown): PharmacySummary {
  const p = obj(raw) ?? {};
  const location = obj(p.location) ?? p;
  return {
    id: str(p.id) ?? '',
    name: str(p.name) ?? '',
    location: point(location),
    addressDescription: str(p.address) ?? str(p.addressDescription) ?? '',
  };
}

const fee = (o: Loose) => gnf(int(o.courierFee ?? o.fee ?? o.earning));

/** The order id an offer is for. The offer itself has its own id, used to accept it. */
export function offerOrderId(raw: unknown): string {
  const o = obj(raw) ?? {};
  return str(o.orderId) ?? str(obj(o.order)?.id) ?? str(o.id) ?? '';
}

export function toOffer(raw: unknown): CourierOrderView {
  const o = obj(raw) ?? {};
  return {
    role: 'courier',
    stage: 'offered',
    id: publicOrderId(offerOrderId(raw)),
    pharmacy: toPharmacy(o.pharmacy),
    deliveryZone: str(o.zone) ?? str(o.deliveryZone) ?? '',
    approximateDistanceKm: num(o.distanceKm) ?? (num(o.distanceMetres) ?? 0) / 1000,
    courierFee: fee(o),
    offerExpiresAt: toDate(o.expiresAt) ?? toDate(o.offerExpiresAt) ?? new Date(Date.now() + 90_000),
  };
}

/** A mission: pickup until checkpoint 1, delivery (with the dropoff) after it. */
export function toMission(raw: unknown): CourierOrderView {
  const o = obj(raw) ?? {};
  const id = publicOrderId(str(o.orderId) ?? str(o.id) ?? '');
  const dropoff = obj(o.dropoff);
  const status = str(o.status);
  if (dropoff) {
    return {
      role: 'courier',
      stage: 'delivery',
      id,
      status: status === 'LIVRAISON_ECHOUEE' ? 'LIVRAISON_ECHOUEE' : 'EN_COURS_DE_LIVRAISON',
      pharmacy: toPharmacy(o.pharmacy),
      courierFee: fee(o),
      dropoff: {
        description: str(dropoff.label) ?? str(dropoff.address) ?? str(dropoff.description) ?? '',
        pin: point(obj(dropoff.location) ?? dropoff),
        arrivalNote: str(dropoff.instructions) ?? str(dropoff.arrivalNote),
        patientFirstName: str(dropoff.recipientFirstName) ?? str(dropoff.firstName) ?? str(dropoff.patientFirstName) ?? '',
        proxyPhone: str(dropoff.proxyPhone) ?? '',
      },
    };
  }
  return {
    role: 'courier',
    stage: 'pickup',
    id,
    status: 'PREPARE',
    pharmacy: toPharmacy(o.pharmacy),
    deliveryZone: str(o.zone) ?? str(o.deliveryZone) ?? '',
    courierFee: fee(o),
  };
}

export function toCompleted(raw: unknown): CompletedMission | null {
  const o = obj(raw);
  const id = o && (str(o.orderId) ?? str(o.id));
  if (!o || !id) return null;
  return {
    id: publicOrderId(id),
    pharmacyName: str(o.pharmacyName) ?? str(obj(o.pharmacy)?.name) ?? '',
    deliveredAt: toDate(o.deliveredAt) ?? new Date(),
    fee: fee(o),
  };
}

/* ------------------------------------------------------------------- scans */

/** The server's refusal reasons (FRONTEND-API §5.4) in the app's vocabulary. */
const REASONS: Record<string, ScanRejection> = {
  format_invalide: 'wrong_checkpoint',
  mauvaise_commande: 'wrong_order',
  mauvais_coursier: 'not_assigned_courier',
  etat_invalide: 'wrong_status',
  hors_zone: 'outside_geofence',
  position_requise: 'outside_geofence',
  code_incorrect: 'wrong_order',
  code_expire: 'token_expired',
  horodatage_invalide: 'token_expired',
};

export function toVerdict(raw: unknown): ScanVerdict {
  const v = obj(raw) ?? {};
  if (v.accepted === true) {
    const metres = num(v.varianceMetres) ?? num(v.locationVarianceMetres);
    return {
      ok: true,
      flags: {
        locationVarianceMetres:
          metres ?? (v.varianceFlagged === true ? DELIVERY_VARIANCE_FLAG_METRES + 1 : undefined),
      },
    };
  }
  return { ok: false, reason: REASONS[str(v.reason) ?? ''] ?? 'wrong_status' };
}

/** The payload a checkpoint scan carries, rebuilt from the app's token. */
export function scanPayload(checkpoint: 'pickup' | 'reception', orderId: string, signature: string): string {
  if (checkpoint === 'pickup') {
    // The pickup label payload is kept whole as the "signature".
    return signature.startsWith('doctoli:pickup:') ? signature : `doctoli:pickup:${orderId}`;
  }
  // Reception: the signature is the 6-digit code, scanned or typed.
  return signature.startsWith('doctoli:reception:') ? signature : `doctoli:reception:${orderId}:${signature}`;
}

/**
 * A stable scan id from what identifies the capture, so a scan re-sent after a
 * dropped connection or from the offline queue is recognised as the same one.
 * UUID-shaped, as the server's idempotency expects.
 */
export function scanIdOf(parts: string[]): string {
  const text = parts.join('|');
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const hex: string[] = [];
  for (let round = 0; round < 4; round += 1) {
    for (let i = 0; i < text.length; i += 1) {
      h1 = Math.imul(h1 ^ text.charCodeAt(i), 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ (text.charCodeAt(i) + round), 0x5bd1e995) >>> 0;
    }
    hex.push(((h1 ^ h2) >>> 0).toString(16).padStart(8, '0'));
    h1 = (h1 + 0x9e3779b9) >>> 0;
  }
  const s = hex.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-4${s.slice(13, 16)}-a${s.slice(17, 20)}-${s.slice(20, 32)}`;
}

export function initialsOf(fullName: string): string {
  return fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}
