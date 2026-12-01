import { describe, expect, it } from 'vitest';

import type { ScanAttempt } from '@doctoli/domain/checkpoint';
import type { GeoPoint, PublicOrderId } from '@doctoli/domain/dto';
import { OrderStatus } from '@doctoli/domain/order';
import { DEMO_OTP_CODE } from '@doctoli/domain/session-policy';

import { createCourierMock } from '../api/mock';
import { createScanQueue, SCAN_QUEUE_KEY } from './scan-queue';

const T0 = Date.UTC(2026, 10, 23, 9, 0, 0);
const KEITA_PHONE = '620114477';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      data.set(k, v);
    },
  };
}

function north(from: GeoPoint, metres: number): GeoPoint {
  return { latitude: from.latitude + metres / 111_195, longitude: from.longitude };
}

/** A real mock, signed in, accepted, picked up, reception token issued. */
async function inDelivery() {
  let clock = T0;
  const mock = createCourierMock({ now: () => clock });
  const api = mock.courierApi;
  const requested = await mock.authApi.requestOtp(KEITA_PHONE);
  if (!requested.ok) throw new Error('otp');
  const verified = await mock.authApi.verifyOtp(requested.challenge.challengeId, DEMO_OTP_CODE);
  if (!verified.ok) throw new Error('verify');
  const courierId = verified.session.courierId;
  await api.goOnline({ latitude: 9.51, longitude: -13.71 });
  const [offer] = await api.listOffers();
  if (offer.stage !== 'offered') throw new Error('offer');
  await api.acceptOffer(offer.id);
  const picked = await api.submitScan('pickup', {
    token: { checkpoint: 'pickup', orderId: offer.id, signature: mock.pickupLabelPayload(offer.id) },
    scannedByCourierId: courierId,
    location: north(offer.pharmacy.location, 20),
    scannedAt: new Date(clock),
  });
  expect(picked.ok).toBe(true);
  const issued = mock.issueReceptionToken(offer.id);
  const mission = await api.getMission(offer.id);
  if (mission.stage !== 'delivery') throw new Error('delivery');

  const reception = (scannedAt: Date, expiresAt?: Date): ScanAttempt => ({
    token: {
      checkpoint: 'reception',
      orderId: offer.id as PublicOrderId,
      signature: mock.receptionCodeOf(offer.id),
      expiresAt,
    },
    scannedByCourierId: courierId,
    location: mission.dropoff.pin,
    scannedAt,
  });
  return { mock, api, courierId, offer, issuedAt: issued.issuedAt, reception, advance: (ms: number) => (clock += ms) };
}

describe('scan queue against the courier mock', () => {
  it('keeps the original scannedAt of an offline reception scan after flush', async () => {
    const ctx = await inDelivery();
    const queue = createScanQueue(memoryStorage(), ctx.api);
    const scannedAt = new Date(ctx.issuedAt + 10_000);
    await queue.enqueue(ctx.reception(scannedAt));
    ctx.advance(10 * 60_000);

    const verdicts = await queue.flush(ctx.courierId);
    expect(verdicts).toEqual([{ ok: true, flags: {} }]);
    expect(ctx.mock.proofOf(ctx.offer.id)?.scannedAt).toEqual(scannedAt);
    expect(queue.pending()).toBe(0);
  });

  it('rejects on sync a scan whose token was already older than 30 s at capture, and drops it', async () => {
    const ctx = await inDelivery();
    const queue = createScanQueue(memoryStorage(), ctx.api);
    await queue.enqueue(ctx.reception(new Date(ctx.issuedAt + 31_000), new Date(ctx.issuedAt + 3_600_000)));
    ctx.advance(10 * 60_000);

    const verdicts = await queue.flush(ctx.courierId);
    expect(verdicts).toEqual([{ ok: false, reason: 'token_expired' }]);
    expect(ctx.mock.statusOf(ctx.offer.id)).toBe(OrderStatus.EN_COURS_DE_LIVRAISON);
    // A rejection is a processed item: never retried forever.
    expect(queue.pending()).toBe(0);
  });

  it('accepts a scan fresh at capture but synced 10 min later, with capturedOffline', async () => {
    const ctx = await inDelivery();
    const queue = createScanQueue(memoryStorage(), ctx.api);
    await queue.enqueue(ctx.reception(new Date(ctx.issuedAt + 10_000)));
    ctx.advance(10 * 60_000);

    const verdicts = await queue.flush(ctx.courierId);
    expect(verdicts).toEqual([{ ok: true, flags: {} }]);
    expect(ctx.mock.statusOf(ctx.offer.id)).toBe(OrderStatus.LIVRE);
    expect(ctx.mock.proofOf(ctx.offer.id)?.capturedOffline).toBe(true);
  });

  it('survives a restart: a new queue over the same storage still has the scan, with real Dates', async () => {
    const ctx = await inDelivery();
    const storage = memoryStorage();
    const first = createScanQueue(storage, ctx.api);
    await first.enqueue(ctx.reception(new Date(ctx.issuedAt + 10_000), new Date(ctx.issuedAt + 30_000)));
    expect(storage.data.has(SCAN_QUEUE_KEY)).toBe(true);
    expect(SCAN_QUEUE_KEY).toBe('doctoli.courier.scanQueue');

    const second = createScanQueue(storage, ctx.api);
    await second.ready;
    expect(second.pending()).toBe(1);
    ctx.advance(10 * 60_000);
    // Dates were revived, otherwise the mock's getTime() calls would throw.
    expect(await second.flush(ctx.courierId)).toEqual([{ ok: true, flags: {} }]);
  });

  it('keeps the items when the sync throws', async () => {
    const ctx = await inDelivery();
    const failing = {
      syncQueuedScans: async () => {
        throw new Error('network down');
      },
    };
    const queue = createScanQueue(memoryStorage(), failing);
    await queue.enqueue(ctx.reception(new Date(ctx.issuedAt + 10_000)));
    await expect(queue.flush(ctx.courierId)).rejects.toThrow('network down');
    expect(queue.pending()).toBe(1);
  });

  it('exposes a rejection through the result, paired with its scan, and removes the item', async () => {
    const ctx = await inDelivery();
    const queue = createScanQueue(memoryStorage(), ctx.api);
    await queue.enqueue(ctx.reception(new Date(ctx.issuedAt + 31_000), new Date(ctx.issuedAt + 3_600_000)));
    const processed = await queue.flushDetailed(ctx.courierId);
    expect(processed).toHaveLength(1);
    expect(processed[0].scan.token.orderId).toBe(ctx.offer.id);
    expect(processed[0].verdict).toEqual({ ok: false, reason: 'token_expired' });
    expect(queue.pending()).toBe(0);
  });

  it('calls the API once for two concurrent flushes', async () => {
    const ctx = await inDelivery();
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const api = {
      syncQueuedScans: async (scans: unknown[]) => {
        calls += 1;
        await gate;
        return scans.map(() => ({ ok: true as const, flags: {} }));
      },
    };
    const queue = createScanQueue(memoryStorage(), api);
    await queue.enqueue(ctx.reception(new Date(ctx.issuedAt + 10_000)));
    const a = queue.flush(ctx.courierId);
    const b = queue.flush(ctx.courierId);
    release();
    await Promise.all([a, b]);
    expect(calls).toBe(1);
  });

  it('keeps a scan enqueued while a flush is in flight', async () => {
    const ctx = await inDelivery();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const api = {
      syncQueuedScans: async (scans: unknown[]) => {
        await gate;
        return scans.map(() => ({ ok: true as const, flags: {} }));
      },
    };
    const queue = createScanQueue(memoryStorage(), api);
    await queue.enqueue(ctx.reception(new Date(ctx.issuedAt + 10_000)));
    const flushing = queue.flush(ctx.courierId);
    await Promise.resolve();
    await queue.enqueue(ctx.reception(new Date(ctx.issuedAt + 11_000)));
    release();
    await flushing;
    expect(queue.pending()).toBe(1);
  });

  describe('per-courier ownership', () => {
    const scanOf = (courierId: string, orderId: string): ScanAttempt => ({
      token: { checkpoint: 'reception', orderId: orderId as PublicOrderId, signature: '000000' },
      scannedByCourierId: courierId,
      location: { latitude: 9.5, longitude: -13.7 },
      scannedAt: new Date(T0),
    });

    async function twoCouriers() {
      const sent: string[][] = [];
      const api = {
        syncQueuedScans: async (scans: ScanAttempt[]) => {
          sent.push(scans.map((s) => s.scannedByCourierId));
          return scans.map(() => ({ ok: true as const, flags: {} }));
        },
      };
      const queue = createScanQueue(memoryStorage(), api);
      await queue.enqueue(scanOf('crs-keita', 'DOC-5101'));
      await queue.enqueue(scanOf('crs-diallo', 'DOC-5102'));
      return { queue, sent };
    }

    it('flushes only the signed-in courier’s scans and leaves the other’s queued', async () => {
      const { queue, sent } = await twoCouriers();
      const verdicts = await queue.flush('crs-diallo');
      expect(verdicts).toHaveLength(1);
      expect(sent).toEqual([['crs-diallo']]);
      expect(queue.pending('crs-keita')).toBe(1);
      expect(queue.pending('crs-diallo')).toBe(0);
      expect(queue.pending()).toBe(1);
    });

    it('sends the first courier’s scan when they sign back in', async () => {
      const { queue, sent } = await twoCouriers();
      await queue.flush('crs-diallo');
      const processed = await queue.flushDetailed('crs-keita');
      expect(processed.map((p) => p.verdict.ok)).toEqual([true]);
      expect(sent).toEqual([['crs-diallo'], ['crs-keita']]);
      expect(queue.pending()).toBe(0);
    });

    it('does not send anything when the owner has no scans', async () => {
      const { queue, sent } = await twoCouriers();
      expect(await queue.flush('crs-nobody')).toEqual([]);
      expect(sent).toEqual([]);
      expect(queue.pending()).toBe(2);
    });
  });
});
