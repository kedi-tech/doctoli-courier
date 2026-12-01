/**
 * The courier's auth and mission APIs against the real server
 * (FRONTEND-API §4.4, §5.4). The courier's identity comes from the token;
 * `scannedByCourierId` in an attempt is never sent.
 */

import type { GeoPoint, PublicOrderId } from '@doctoli/domain/dto';
import type { QueuedScan, ScanAttempt, ScanVerdict } from '@doctoli/domain/checkpoint';
import { gnf } from '@doctoli/domain/money';
import { normalisePhone } from '@doctoli/domain/session';
import { isApiError, type ServerSession } from '@doctoli/api-client';

import type { CourierAppApi, CourierAuthApi, CourierSession, CurrentCourier } from '../contract';
import { UserFacingError } from '@/lib/errors';

import { authClient, http, intents } from './http';
import {
  initialsOf,
  offerOrderId,
  scanIdOf,
  scanPayload,
  toCompleted,
  toMission,
  toOffer,
  toVerdict,
} from './mappers';

/* ------------------------------------------------------------ change feed */

const listeners = new Set<() => void>();
let ticker: ReturnType<typeof setInterval> | undefined;
/** Offers last 90 s: poll often enough that one is seen with time to accept it. */
const POLL_MS = 5_000;

export function subscribeChanges(cb: () => void): () => void {
  listeners.add(cb);
  ticker ??= setInterval(() => listeners.forEach((l) => l()), POLL_MS);
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0 && ticker) {
      clearInterval(ticker);
      ticker = undefined;
    }
  };
}

const changed = () => listeners.forEach((l) => l());

/* ---------------------------------------------------------------- session */

let current: CurrentCourier | null = null;
/** The last position the app reported; arrival and failure reports carry it. */
let lastPoint: GeoPoint | undefined;

export function getBackendCourier(): CurrentCourier | null {
  return current;
}

async function toSession(server: ServerSession): Promise<CourierSession> {
  const fullName = server.fullName ?? '';
  const badge = await http
    .get<{ badgeCode?: string; qr?: string }>('/courier/badge')
    .catch(() => ({}) as { badgeCode?: string; qr?: string });
  current = {
    id: server.courierId ?? server.accountId,
    fullName,
    initials: initialsOf(fullName),
    badgeCode: badge.badgeCode ?? '',
  };
  return {
    token: (await http.tokens.load())?.accessToken ?? '',
    courierId: current.id,
    phone: server.phone,
    fullName,
    initials: current.initials,
  };
}

export const backendCourierAuthApi: CourierAuthApi = {
  async requestOtp(phone) {
    const normalised = normalisePhone(phone);
    try {
      const sent = await authClient.requestOtp(normalised);
      const now = Date.now();
      return {
        ok: true,
        challenge: {
          challengeId: normalised,
          expiresAt: new Date(now + sent.expiresInSec * 1000),
          canResendAt: new Date(now + sent.retryAfterSec * 1000),
        },
      };
    } catch (error) {
      if (isApiError(error, 'unknown_account')) return { ok: false, reason: 'unknown_account' };
      if (isApiError(error, 'account_suspended') || isApiError(error, 'forbidden')) {
        return { ok: false, reason: 'account_suspended' };
      }
      throw error;
    }
  },

  async verifyOtp(challengeId, code) {
    try {
      const result = await authClient.verifyOtp(challengeId, code);
      return { ok: true, session: await toSession(result.session) };
    } catch (error) {
      if (isApiError(error, 'wrong_otp')) return { ok: false, reason: 'invalid_code' };
      if (isApiError(error, 'otp_expired')) return { ok: false, reason: 'expired' };
      if (isApiError(error, 'otp_locked') || isApiError(error, 'too_many_requests')) {
        return { ok: false, reason: 'too_many_attempts' };
      }
      throw error;
    }
  },

  async restoreSession() {
    // The stored session is only a hint; the refresh token is the credential.
    try {
      const me = await authClient.restore();
      return me ? await toSession(me) : null;
    } catch {
      return null;
    }
  },

  async signOut() {
    current = null;
    await authClient.logout();
  },
};

/* --------------------------------------------------------------- missions */

/** Offers are accepted by their own id; the app knows them by order id. */
const offerIds = new Map<string, string>();

const location = (p: GeoPoint) => ({ lat: p.latitude, lng: p.longitude });

function scanBody(attempt: ScanAttempt, offline: boolean) {
  const { token } = attempt;
  const scannedAt = attempt.scannedAt.toISOString();
  return {
    scanId: scanIdOf([token.checkpoint, token.orderId, token.signature, scannedAt]),
    orderId: token.orderId,
    checkpoint: token.checkpoint,
    payload: scanPayload(token.checkpoint, token.orderId, token.signature),
    scannedAt,
    location: location(attempt.location),
    offline,
  };
}

/** A refusal the server explained is an answer, not a dead network: it must not be queued. */
function asAnswer(error: unknown): never {
  if (isApiError(error) && error.status >= 400 && error.status < 500 && error.status !== 401) {
    throw new UserFacingError(error.message);
  }
  throw error;
}

export const backendCourierApi: CourierAppApi = {
  async goOnline(at) {
    lastPoint = at;
    await http.post('/courier/online', { location: location(at) });
    changed();
  },

  async goOffline() {
    await http.post('/courier/offline');
    changed();
  },

  async listOffers() {
    const rows = await http.get<unknown[]>('/courier/offers');
    for (const row of rows) {
      const id = (row as { id?: string })?.id;
      if (id) offerIds.set(offerOrderId(row), id);
    }
    return rows.map(toOffer);
  },

  async acceptOffer(id) {
    try {
      await http.post<unknown>(`/courier/offers/${encodeURIComponent(offerIds.get(id) ?? id)}/accept`);
      changed();
      // Read the mission back rather than guess the accept response's shape.
      return toMission(await http.get<unknown>(`/courier/missions/${encodeURIComponent(id)}`));
    } catch (error) {
      return asAnswer(error);
    }
  },

  async declineOffer(id) {
    await http.post(`/courier/offers/${encodeURIComponent(offerIds.get(id) ?? id)}/decline`).catch(asAnswer);
    changed();
  },

  async submitScan(_checkpoint, attempt): Promise<ScanVerdict> {
    lastPoint = attempt.location;
    const body = scanBody(attempt, false);
    try {
      const raw = await http.post<unknown>('/courier/scans', body, { idempotencyKey: body.scanId });
      changed();
      return toVerdict(raw);
    } catch (error) {
      return asAnswer(error);
    }
  },

  async syncQueuedScans(scans: QueuedScan[]) {
    if (scans.length === 0) return [];
    const bodies = scans.map((s) => scanBody(s, true));
    const raw = await intents.run(`sync:${bodies.map((b) => b.scanId).join(',')}`, (key) =>
      http.post<unknown>('/courier/scans/sync', { scans: bodies }, { idempotencyKey: key }),
    );
    changed();
    const results = Array.isArray(raw) ? raw : ((raw as { results?: unknown[]; scans?: unknown[] })?.results ?? (raw as { scans?: unknown[] })?.scans ?? []);
    const byId = new Map(results.map((r) => [String((r as { scanId?: string })?.scanId ?? ''), r]));
    return bodies.map((b, i) => toVerdict(byId.get(b.scanId) ?? results[i]));
  },

  async reportArrival(id) {
    await http
      .post(`/courier/missions/${encodeURIComponent(id)}/arrival`, { location: lastPoint ? location(lastPoint) : undefined })
      .catch(asAnswer);
    changed();
  },

  async reportFailedDelivery(id, reason) {
    try {
      const raw = await http.post<unknown>(`/courier/missions/${encodeURIComponent(id)}/failed`, {
        reason,
        location: lastPoint ? location(lastPoint) : undefined,
      });
      changed();
      const mission = (raw as { mission?: unknown } | undefined)?.mission ?? raw;
      return toMission(mission ?? (await http.get<unknown>(`/courier/missions/${encodeURIComponent(id)}`)));
    } catch (error) {
      return asAnswer(error);
    }
  },

  async getWalletBalance() {
    const raw = await http.get<{ balance?: number; available?: number } | number>('/courier/wallet');
    const value = typeof raw === 'number' ? raw : (raw.balance ?? raw.available ?? 0);
    return gnf(Math.max(0, Math.round(value)));
  },

  async requestPayout(expected) {
    try {
      const raw = await intents.run(`payout:${expected}`, (key) =>
        http.post<{ reference?: string; id?: string; amount?: number }>(
          '/courier/payouts',
          { amount: expected },
          { idempotencyKey: key },
        ),
      );
      changed();
      return { reference: raw.reference ?? raw.id ?? '', amount: gnf(Math.round(raw.amount ?? expected)) };
    } catch (error) {
      return asAnswer(error);
    }
  },

  async listMissions() {
    const rows = await http.get<unknown[]>('/courier/missions');
    return rows.map(toMission);
  },

  async getMission(id: PublicOrderId) {
    return toMission(await http.get<unknown>(`/courier/missions/${encodeURIComponent(id)}`));
  },

  async listCompletedToday() {
    const rows = await http.get<unknown[]>('/courier/missions/completed-today');
    return rows
      .flatMap((r) => toCompleted(r) ?? [])
      .sort((a, b) => a.deliveredAt.getTime() - b.deliveredAt.getTime());
  },
};
