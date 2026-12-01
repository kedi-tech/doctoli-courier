import { describe, expect, it, vi } from 'vitest';

import {
  distanceMetres,
  queueScan,
  type Checkpoint,
  type ScanAttempt,
} from '@doctoli/domain/checkpoint';
import { hasDropoff, type CourierOrderView, type GeoPoint, type PublicOrderId } from '@doctoli/domain/dto';
import { gnf } from '@doctoli/domain/money';
import { DEMO_OTP_CODE } from '@doctoli/domain/session-policy';
import { OrderStatus } from '@doctoli/domain/order';

import { createCourierMock } from './index';

const T0 = Date.UTC(2026, 10, 23, 9, 0, 0);
const KEITA_PHONE = '620114477';
const DIALLO_PHONE = '628225588';

/** A point `metres` due north of `from`. */
function north(from: GeoPoint, metres: number): GeoPoint {
  return { latitude: from.latitude + metres / 111_195, longitude: from.longitude };
}

function setup() {
  let clock = T0;
  const mock = createCourierMock({ now: () => clock });
  const advance = (ms: number) => {
    clock += ms;
  };
  const signIn = async (phone: string) => {
    const requested = await mock.authApi.requestOtp(phone);
    if (!requested.ok) throw new Error('requestOtp refused');
    const verified = await mock.authApi.verifyOtp(requested.challenge.challengeId, DEMO_OTP_CODE);
    if (!verified.ok) throw new Error('verifyOtp refused');
    return verified.session;
  };
  return { mock, api: mock.courierApi, advance, signIn, now: () => clock };
}

function attempt(
  checkpoint: Checkpoint,
  orderId: PublicOrderId,
  signature: string,
  location: GeoPoint,
  courierId: string,
  scannedAt: Date,
  expiresAt?: Date,
): ScanAttempt {
  return {
    token: { checkpoint, orderId, signature, expiresAt },
    scannedByCourierId: courierId,
    location,
    scannedAt,
  };
}

async function acceptFirst(ctx: ReturnType<typeof setup>) {
  const session = await ctx.signIn(KEITA_PHONE);
  await ctx.api.goOnline({ latitude: 9.51, longitude: -13.71 });
  const [offer] = await ctx.api.listOffers();
  if (offer.stage !== 'offered') throw new Error('expected an offer');
  const view = await ctx.api.acceptOffer(offer.id);
  return { session, offer, view };
}

async function pickUp(ctx: ReturnType<typeof setup>) {
  const accepted = await acceptFirst(ctx);
  const { offer, session } = accepted;
  const verdict = await ctx.api.submitScan(
    'pickup',
    attempt(
      'pickup',
      offer.id,
      ctx.mock.pickupLabelPayload(offer.id),
      north(offer.pharmacy.location, 20),
      session.courierId,
      new Date(ctx.now()),
    ),
  );
  expect(verdict.ok).toBe(true);
  return accepted;
}

describe('courier mock — auth', () => {
  it('signs in an enrolled courier with the demo code', async () => {
    const ctx = setup();
    expect(ctx.mock.getCurrentCourier()).toBeNull();
    await ctx.signIn(KEITA_PHONE);
    expect(ctx.mock.getCurrentCourier()).toEqual({
      id: 'crs-keita',
      fullName: 'Sekou Keita',
      initials: 'SK',
      badgeCode: 'CRS-4412',
    });
  });

  it('refuses an unknown number with a French reason', async () => {
    const ctx = setup();
    const result = await ctx.mock.authApi.requestOtp('611000000');
    expect(result).toEqual({ ok: false, reason: 'unknown_account' });
    expect(ctx.mock.unknownAccountMessage).toBe("Ce numéro n'est pas enregistré comme coursier.");
  });

  it('refuses a wrong OTP', async () => {
    const ctx = setup();
    const requested = await ctx.mock.authApi.requestOtp(DIALLO_PHONE);
    if (!requested.ok) throw new Error('requestOtp refused');
    const verified = await ctx.mock.authApi.verifyOtp(requested.challenge.challengeId, '999999');
    expect(verified).toEqual({ ok: false, reason: 'invalid_code' });
  });
});

describe('courier mock — offers', () => {
  it('lists 3 offered views after goOnline', async () => {
    const ctx = setup();
    await ctx.signIn(KEITA_PHONE);
    await ctx.api.goOnline({ latitude: 9.51, longitude: -13.71 });
    const offers = await ctx.api.listOffers();
    expect(offers).toHaveLength(3);
    for (const offer of offers) {
      expect(offer.stage).toBe('offered');
      if (offer.stage !== 'offered') continue;
      expect(['Kaloum', 'Ratoma', 'Matoto']).toContain(offer.deliveryZone);
      expect(offer.offerExpiresAt.getTime()).toBe(T0 + 90_000);
      // Zone, distance and fee only: no address before acceptance.
      expect('dropoff' in offer).toBe(false);
      expect(Object.keys(offer).sort()).toEqual(
        [
          'approximateDistanceKm',
          'courierFee',
          'deliveryZone',
          'id',
          'offerExpiresAt',
          'pharmacy',
          'role',
          'stage',
        ].sort(),
      );
    }
    expect(new Set(offers.map((o) => (o.stage === 'offered' ? o.pharmacy.id : ''))).size).toBe(2);
  });

  it('lists nothing while offline', async () => {
    const ctx = setup();
    await ctx.signIn(KEITA_PHONE);
    expect(await ctx.api.listOffers()).toEqual([]);
    await ctx.api.goOnline({ latitude: 9.51, longitude: -13.71 });
    await ctx.api.goOffline();
    expect(await ctx.api.listOffers()).toEqual([]);
  });

  it('acceptOffer returns a pickup view with no dropoff key', async () => {
    const ctx = setup();
    const { view } = await acceptFirst(ctx);
    expect(view.stage).toBe('pickup');
    expect('dropoff' in view).toBe(false);
    if (view.stage === 'pickup') expect(view.status).toBe(OrderStatus.PREPARE);
  });

  it('declineOffer removes it from listOffers', async () => {
    const ctx = setup();
    await ctx.signIn(KEITA_PHONE);
    await ctx.api.goOnline({ latitude: 9.51, longitude: -13.71 });
    const [first] = await ctx.api.listOffers();
    await ctx.api.declineOffer(first.id);
    const remaining = await ctx.api.listOffers();
    expect(remaining).toHaveLength(2);
    expect(remaining.map((o) => o.id)).not.toContain(first.id);
  });

  it('does not list offers past offerExpiresAt', async () => {
    const ctx = setup();
    await ctx.signIn(KEITA_PHONE);
    await ctx.api.goOnline({ latitude: 9.51, longitude: -13.71 });
    ctx.advance(89_999);
    expect(await ctx.api.listOffers()).toHaveLength(3);
    ctx.advance(1);
    expect(await ctx.api.listOffers()).toEqual([]);
  });

  it('refuses to accept an expired offer', async () => {
    const ctx = setup();
    await ctx.signIn(KEITA_PHONE);
    await ctx.api.goOnline({ latitude: 9.51, longitude: -13.71 });
    const [first] = await ctx.api.listOffers();
    ctx.advance(90_000);
    await expect(ctx.api.acceptOffer(first.id)).rejects.toThrow('Cette offre a expiré.');
  });

  it('after accept, another courier can neither see nor accept the same offer', async () => {
    const ctx = setup();
    const { offer } = await acceptFirst(ctx);
    await ctx.mock.authApi.signOut();

    await ctx.signIn(DIALLO_PHONE);
    await ctx.api.goOnline({ latitude: 9.51, longitude: -13.71 });
    const visible = await ctx.api.listOffers();
    expect(visible).toHaveLength(2);
    expect(visible.map((o) => o.id)).not.toContain(offer.id);
    await expect(ctx.api.acceptOffer(offer.id)).rejects.toThrow(
      'Cette course a déjà été acceptée par un autre coursier.',
    );
  });
});

describe('courier mock — checkpoint 1 (pickup)', () => {
  it('rejects a pickup scan 150 m from the pharmacy (geofence)', async () => {
    const ctx = setup();
    const { offer, session } = await acceptFirst(ctx);
    const location = north(offer.pharmacy.location, 150);
    expect(Math.round(distanceMetres(location, offer.pharmacy.location))).toBe(150);

    const verdict = await ctx.api.submitScan(
      'pickup',
      attempt(
        'pickup',
        offer.id,
        ctx.mock.pickupLabelPayload(offer.id),
        location,
        session.courierId,
        new Date(ctx.now()),
      ),
    );
    expect(verdict).toEqual({ ok: false, reason: 'outside_geofence' });
    const mission = await ctx.api.getMission(offer.id);
    expect(mission.stage).toBe('pickup');
  });

  it('accepts a pickup scan 20 m away: EN_COURS_DE_LIVRAISON with dropoff', async () => {
    const ctx = setup();
    const { offer } = await pickUp(ctx);
    const mission: CourierOrderView = await ctx.api.getMission(offer.id);
    expect(mission.stage).toBe('delivery');
    expect(hasDropoff(mission)).toBe(true);
    if (!hasDropoff(mission)) return;
    expect(mission.status).toBe(OrderStatus.EN_COURS_DE_LIVRAISON);
    expect(['Ibrahim', 'Mamadou Saliou', 'Ansoumane', 'Jean Claude', 'Sekou', 'Aliou']).toContain(
      mission.dropoff.patientFirstName,
    );
    expect(mission.dropoff.proxyPhone).toBeTruthy();
    expect(mission.dropoff.description).toBeTruthy();
  });

  it('rejects a second scan of the same label (wrong_status)', async () => {
    const ctx = setup();
    const { offer, session } = await pickUp(ctx);
    const verdict = await ctx.api.submitScan(
      'pickup',
      attempt(
        'pickup',
        offer.id,
        ctx.mock.pickupLabelPayload(offer.id),
        north(offer.pharmacy.location, 20),
        session.courierId,
        new Date(ctx.now()),
      ),
    );
    expect(verdict).toEqual({ ok: false, reason: 'wrong_status' });
  });

  it('rejects a label from another order (wrong_order)', async () => {
    const ctx = setup();
    const { offer, session } = await acceptFirst(ctx);
    const verdict = await ctx.api.submitScan(
      'pickup',
      attempt(
        'pickup',
        offer.id,
        'doctoli:pickup:DOC-0000',
        north(offer.pharmacy.location, 20),
        session.courierId,
        new Date(ctx.now()),
      ),
    );
    expect(verdict).toEqual({ ok: false, reason: 'wrong_order' });
  });
});

describe('courier mock — checkpoint 2 (reception)', () => {
  it('rejects a wrong reception code', async () => {
    const ctx = setup();
    const { offer, session } = await pickUp(ctx);
    const mission = await ctx.api.getMission(offer.id);
    if (!hasDropoff(mission)) throw new Error('expected delivery view');
    const verdict = await ctx.api.submitScan(
      'reception',
      attempt('reception', offer.id, '000001', mission.dropoff.pin, session.courierId, new Date(ctx.now())),
    );
    expect(verdict).toEqual({ ok: false, reason: 'wrong_order' });
    expect((await ctx.api.getMission(offer.id)).stage).toBe('delivery');
  });

  it('accepts the correct code: LIVRE, wallet credited with courierFee, proof recorded', async () => {
    const ctx = setup();
    const { offer, session } = await pickUp(ctx);
    const mission = await ctx.api.getMission(offer.id);
    if (!hasDropoff(mission)) throw new Error('expected delivery view');
    const before = await ctx.api.getWalletBalance();

    const scannedAt = new Date(ctx.now());
    const verdict = await ctx.api.submitScan(
      'reception',
      attempt(
        'reception',
        offer.id,
        ctx.mock.receptionCodeOf(offer.id),
        mission.dropoff.pin,
        session.courierId,
        scannedAt,
      ),
    );
    expect(verdict.ok).toBe(true);
    expect(ctx.mock.statusOf(offer.id)).toBe(OrderStatus.LIVRE);
    expect(await ctx.api.getWalletBalance()).toBe(before + mission.courierFee);
    expect(ctx.mock.proofOf(offer.id)).toEqual({
      scannedAt,
      location: mission.dropoff.pin,
      courierId: 'crs-keita',
      capturedOffline: false,
    });
    // Delivered missions leave the active list.
    expect((await ctx.api.listMissions()).map((m) => m.id)).not.toContain(offer.id);
  });

  it('reportFailedDelivery gives LIVRAISON_ECHOUEE', async () => {
    const ctx = setup();
    const { offer } = await pickUp(ctx);
    const view = await ctx.api.reportFailedDelivery(offer.id, 'absent');
    expect(view.stage).toBe('delivery');
    if (view.stage === 'delivery') expect(view.status).toBe(OrderStatus.LIVRAISON_ECHOUEE);
    expect(ctx.mock.statusOf(offer.id)).toBe(OrderStatus.LIVRAISON_ECHOUEE);
  });

  it('reportFailedDelivery refuses a reason outside the list', async () => {
    const ctx = setup();
    const { offer } = await pickUp(ctx);
    await expect(ctx.api.reportFailedDelivery(offer.id, 'pluie')).rejects.toThrow(
      'Motif d’échec inconnu.',
    );
  });

  it('reportFailedDelivery refuses before the pickup scan', async () => {
    const ctx = setup();
    const { offer } = await acceptFirst(ctx);
    await expect(ctx.api.reportFailedDelivery(offer.id, 'absent')).rejects.toThrow(
      'Le colis n’a pas encore été récupéré à la pharmacie.',
    );
  });
});

/** Picks up the first offer, then returns what a reception scan needs. */
async function inDelivery(ctx: ReturnType<typeof setup>) {
  const { offer, session } = await pickUp(ctx);
  const mission = await ctx.api.getMission(offer.id);
  if (!hasDropoff(mission)) throw new Error('expected delivery view');
  // The token was issued by the pickup scan, at the current mock time.
  const issuedAt = ctx.now();
  const reception = (code: string, scannedAt: Date, expiresAt?: Date) =>
    attempt('reception', offer.id, code, mission.dropoff.pin, session.courierId, scannedAt, expiresAt);
  return { offer, session, mission, issuedAt, reception };
}

describe('courier mock — reception token TTL (server-side issue time)', () => {
  it('rejects a capture 31 s after issue even with a far-future client expiresAt', async () => {
    const ctx = setup();
    const { offer, issuedAt, reception } = await inDelivery(ctx);
    ctx.advance(31_000);
    const verdict = await ctx.api.submitScan(
      'reception',
      reception(ctx.mock.receptionCodeOf(offer.id), new Date(issuedAt + 31_000), new Date(issuedAt + 3_600_000)),
    );
    expect(verdict).toEqual({ ok: false, reason: 'token_expired' });
    expect(ctx.mock.statusOf(offer.id)).toBe(OrderStatus.EN_COURS_DE_LIVRAISON);
  });

  it('rejects a capture 31 s after issue when the client omits expiresAt', async () => {
    const ctx = setup();
    const { offer, issuedAt, reception } = await inDelivery(ctx);
    ctx.advance(31_000);
    const verdict = await ctx.api.submitScan(
      'reception',
      reception(ctx.mock.receptionCodeOf(offer.id), new Date(issuedAt + 31_000)),
    );
    expect(verdict).toEqual({ ok: false, reason: 'token_expired' });
  });

  it('accepts a capture 29 s after issue', async () => {
    const ctx = setup();
    const { offer, issuedAt, reception } = await inDelivery(ctx);
    ctx.advance(29_000);
    const verdict = await ctx.api.submitScan(
      'reception',
      reception(ctx.mock.receptionCodeOf(offer.id), new Date(issuedAt + 29_000)),
    );
    expect(verdict.ok).toBe(true);
    expect(ctx.mock.statusOf(offer.id)).toBe(OrderStatus.LIVRE);
  });

  it('after issueReceptionToken, refuses the old code and accepts the new one', async () => {
    const ctx = setup();
    const { offer, reception } = await inDelivery(ctx);
    const oldCode = ctx.mock.receptionCodeOf(offer.id);
    ctx.advance(25_000);
    const rotated = ctx.mock.issueReceptionToken(offer.id);
    expect(rotated.code).not.toBe(oldCode);
    expect(rotated.code).toMatch(/^\d{6}$/);
    expect(ctx.mock.receptionCodeOf(offer.id)).toBe(rotated.code);

    // 20 s later: past the old token's 30 s, inside the new one's.
    ctx.advance(20_000);
    const stale = await ctx.api.submitScan('reception', reception(oldCode, new Date(ctx.now())));
    expect(stale).toEqual({ ok: false, reason: 'wrong_order' });
    const fresh = await ctx.api.submitScan('reception', reception(rotated.code, new Date(ctx.now())));
    expect(fresh.ok).toBe(true);
  });
});

describe('courier mock — offline sync', () => {
  it('accepts a scan captured 10 s after issue but synced 10 min later, marked capturedOffline', async () => {
    const ctx = setup();
    const { offer, issuedAt, reception } = await inDelivery(ctx);
    const scannedAt = new Date(issuedAt + 10_000);
    const queued = queueScan(reception(ctx.mock.receptionCodeOf(offer.id), scannedAt));

    ctx.advance(10 * 60_000);
    const verdicts = await ctx.api.syncQueuedScans([queued]);
    expect(verdicts).toEqual([{ ok: true, flags: {} }]);
    expect(ctx.mock.statusOf(offer.id)).toBe(OrderStatus.LIVRE);
    expect(ctx.mock.proofOf(offer.id)).toMatchObject({
      scannedAt,
      capturedOffline: true,
      courierId: 'crs-keita',
    });
  });

  it('rejects on sync a scan captured 31 s after issue', async () => {
    const ctx = setup();
    const { offer, issuedAt, reception } = await inDelivery(ctx);
    const queued = queueScan(
      reception(ctx.mock.receptionCodeOf(offer.id), new Date(issuedAt + 31_000), new Date(issuedAt + 3_600_000)),
    );
    ctx.advance(10 * 60_000);
    const verdicts = await ctx.api.syncQueuedScans([queued]);
    expect(verdicts).toEqual([{ ok: false, reason: 'token_expired' }]);
    expect(ctx.mock.statusOf(offer.id)).toBe(OrderStatus.EN_COURS_DE_LIVRAISON);
  });
});

describe('courier mock — scan time is the server’s (I1)', () => {
  it('online: refuses a backdated scan, judging at the server clock', async () => {
    const ctx = setup();
    const { offer, issuedAt, reception } = await inDelivery(ctx);
    ctx.advance(31_000);
    // The client claims the scan happened 5 s after issue; the server is 31 s in.
    const verdict = await ctx.api.submitScan(
      'reception',
      reception(ctx.mock.receptionCodeOf(offer.id), new Date(issuedAt + 5_000)),
    );
    expect(verdict).toEqual({ ok: false, reason: 'token_expired' });
    expect(ctx.mock.statusOf(offer.id)).toBe(OrderStatus.EN_COURS_DE_LIVRAISON);
  });

  it('online: records the server time on the proof, not the client’s', async () => {
    const ctx = setup();
    const { offer, issuedAt, reception } = await inDelivery(ctx);
    ctx.advance(10_000);
    const verdict = await ctx.api.submitScan(
      'reception',
      reception(ctx.mock.receptionCodeOf(offer.id), new Date(issuedAt - 60_000)),
    );
    expect(verdict.ok).toBe(true);
    expect(ctx.mock.proofOf(offer.id)?.scannedAt).toEqual(new Date(issuedAt + 10_000));
  });

  it('offline: refuses a scannedAt before the token was issued', async () => {
    const ctx = setup();
    const { offer, issuedAt, reception } = await inDelivery(ctx);
    const queued = queueScan(reception(ctx.mock.receptionCodeOf(offer.id), new Date(issuedAt - 1_000)));
    ctx.advance(60_000);
    expect(await ctx.api.syncQueuedScans([queued])).toEqual([{ ok: false, reason: 'token_expired' }]);
    expect(ctx.mock.statusOf(offer.id)).toBe(OrderStatus.EN_COURS_DE_LIVRAISON);
  });

  it('offline: refuses a scannedAt in the future of the sync', async () => {
    const ctx = setup();
    const { offer, issuedAt, reception } = await inDelivery(ctx);
    ctx.advance(5_000);
    // Captured "at" issue + 20 s, but the server is only at issue + 5 s.
    const queued = queueScan(reception(ctx.mock.receptionCodeOf(offer.id), new Date(issuedAt + 20_000)));
    expect(await ctx.api.syncQueuedScans([queued])).toEqual([{ ok: false, reason: 'token_expired' }]);
    expect(ctx.mock.statusOf(offer.id)).toBe(OrderStatus.EN_COURS_DE_LIVRAISON);
  });

  it('burns the reception code after one accepted use: a replay is refused', async () => {
    const ctx = setup();
    const { offer, reception } = await inDelivery(ctx);
    const code = ctx.mock.receptionCodeOf(offer.id);
    ctx.advance(5_000);
    expect((await ctx.api.submitScan('reception', reception(code, new Date(ctx.now())))).ok).toBe(true);
    ctx.advance(1_000);
    const replay = await ctx.api.submitScan('reception', reception(code, new Date(ctx.now())));
    expect(replay).toEqual({ ok: false, reason: 'wrong_status' });
    const queuedReplay = await ctx.api.syncQueuedScans([queueScan(reception(code, new Date(ctx.now())))]);
    expect(queuedReplay).toEqual([{ ok: false, reason: 'wrong_status' }]);
  });

  it('refuses a reception scan before any token exists (wrong_status)', async () => {
    const ctx = setup();
    const { offer, session } = await acceptFirst(ctx);
    const verdict = await ctx.api.submitScan(
      'reception',
      attempt('reception', offer.id, '123456', offer.pharmacy.location, session.courierId, new Date(ctx.now()), new Date(ctx.now() + 3_600_000)),
    );
    expect(verdict).toEqual({ ok: false, reason: 'wrong_status' });
  });
});

describe('courier mock — scanner identity', () => {
  it('refuses a pickup scan forged in another courier’s name', async () => {
    const ctx = setup();
    const { offer } = await acceptFirst(ctx); // accepted by crs-keita
    await ctx.mock.authApi.signOut();
    await ctx.signIn(DIALLO_PHONE);

    const verdict = await ctx.api.submitScan(
      'pickup',
      attempt(
        'pickup',
        offer.id,
        ctx.mock.pickupLabelPayload(offer.id),
        north(offer.pharmacy.location, 20),
        'crs-keita',
        new Date(ctx.now()),
      ),
    );
    expect(verdict).toEqual({ ok: false, reason: 'not_assigned_courier' });
    expect(ctx.mock.statusOf(offer.id)).toBe(OrderStatus.PREPARE);
  });
});

describe('courier mock — wallet', () => {
  it('requestPayout returns the balance and zeroes it; a zero balance throws in French', async () => {
    const ctx = setup();
    const { offer, session } = await pickUp(ctx);
    const mission = await ctx.api.getMission(offer.id);
    if (!hasDropoff(mission)) throw new Error('expected delivery view');
    await ctx.api.submitScan(
      'reception',
      attempt(
        'reception',
        offer.id,
        ctx.mock.receptionCodeOf(offer.id),
        mission.dropoff.pin,
        session.courierId,
        new Date(ctx.now()),
      ),
    );
    const balance = await ctx.api.getWalletBalance();
    expect(balance).toBe(mission.courierFee);

    const payout = await ctx.api.requestPayout(balance);
    expect(payout.amount).toBe(balance);
    expect(payout.reference).toMatch(/^PAY-/);
    expect(await ctx.api.getWalletBalance()).toBe(0);
    await expect(ctx.api.requestPayout(gnf(0))).rejects.toThrow('Aucun gain à retirer.');
  });

  it('refuses a payout whose confirmed amount no longer matches the balance', async () => {
    const ctx = setup();
    const { offer, session } = await pickUp(ctx);
    const mission = await ctx.api.getMission(offer.id);
    if (!hasDropoff(mission)) throw new Error('expected delivery view');
    await ctx.api.submitScan(
      'reception',
      attempt('reception', offer.id, ctx.mock.receptionCodeOf(offer.id), mission.dropoff.pin, session.courierId, new Date(ctx.now())),
    );
    const balance = await ctx.api.getWalletBalance();
    // The courier confirmed an older figure: nothing is paid out.
    await expect(ctx.api.requestPayout(gnf(balance - 1))).rejects.toThrow('Le solde a changé, réessayez.');
    expect(await ctx.api.getWalletBalance()).toBe(balance);
  });
});

describe('courier mock — completed today', () => {
  async function deliver(ctx: ReturnType<typeof setup>) {
    const { offer, session } = await pickUp(ctx);
    const mission = await ctx.api.getMission(offer.id);
    if (!hasDropoff(mission)) throw new Error('expected delivery view');
    await ctx.api.submitScan(
      'reception',
      attempt(
        'reception',
        offer.id,
        ctx.mock.receptionCodeOf(offer.id),
        mission.dropoff.pin,
        session.courierId,
        new Date(ctx.now()),
      ),
    );
    return { offer, mission };
  }

  it('lists today’s delivered missions with only pharmacy, time and fee', async () => {
    const ctx = setup();
    const { offer, mission } = await deliver(ctx);
    const done = await ctx.api.listCompletedToday();
    expect(done).toEqual([
      {
        id: offer.id,
        pharmacyName: offer.pharmacy.name,
        deliveredAt: new Date(T0),
        fee: mission.courierFee,
      },
    ]);
    // Privacy: nothing about the dropoff or the patient leaves the mock.
    expect(Object.keys(done[0]).sort()).toEqual(['deliveredAt', 'fee', 'id', 'pharmacyName']);
    const text = JSON.stringify(done);
    if (!hasDropoff(mission)) throw new Error('expected delivery view');
    expect(text).not.toContain(mission.dropoff.description);
    expect(text).not.toContain(mission.dropoff.patientFirstName);
    expect(text).not.toContain(mission.dropoff.proxyPhone);
    expect(text).not.toContain('latitude');
  });

  it('keeps only the current UTC day', async () => {
    const ctx = setup();
    await deliver(ctx);
    ctx.advance(60 * 60 * 1000);
    expect(await ctx.api.listCompletedToday()).toHaveLength(1);
    // 09:00 delivery; at 00:00 the next day it is no longer “today”.
    ctx.advance(15 * 60 * 60 * 1000);
    expect(await ctx.api.listCompletedToday()).toHaveLength(0);
  });

  it('excludes open missions and other couriers’ deliveries', async () => {
    const ctx = setup();
    await ctx.signIn(KEITA_PHONE);
    expect(await ctx.api.listCompletedToday()).toEqual([]);
    await deliver(ctx);
    await ctx.signIn(DIALLO_PHONE);
    expect(await ctx.api.listCompletedToday()).toEqual([]);
  });
});

describe('restoreSession', () => {
  it('re-binds the current courier from a stored session without any OTP', async () => {
    const first = setup();
    const stored = await first.signIn(KEITA_PHONE);

    // A fresh mock is a relaunched app: it has forgotten who is signed in.
    const { mock } = setup();
    expect(mock.getCurrentCourier()).toBeNull();
    const requestOtp = vi.spyOn(mock.authApi, 'requestOtp');

    const restored = await mock.authApi.restoreSession(stored);
    expect(restored?.courierId).toBe(stored.courierId);
    expect(mock.getCurrentCourier()?.id).toBe(stored.courierId);
    expect(requestOtp).not.toHaveBeenCalled();
  });

  it('returns null for an unknown courier and signs nobody in', async () => {
    const { mock } = setup();
    const restored = await mock.authApi.restoreSession({
      token: 'tok-x',
      courierId: 'crs-unknown',
      phone: '600000000',
      fullName: 'Nobody',
      initials: 'N',
    });
    expect(restored).toBeNull();
    expect(mock.getCurrentCourier()).toBeNull();
  });
});
