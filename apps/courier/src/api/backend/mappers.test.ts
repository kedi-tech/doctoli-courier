import { describe, expect, it } from 'vitest';

import { scanIdOf, scanPayload, toMission, toOffer, toVerdict } from './mappers';

describe('toVerdict (FRONTEND-API §5.4)', () => {
  it('accepted, with and without a variance flag', () => {
    expect(toVerdict({ scanId: 's', accepted: true, reason: null, varianceFlagged: false })).toEqual({
      ok: true,
      flags: { locationVarianceMetres: undefined },
    });
    const flagged = toVerdict({ accepted: true, varianceFlagged: true });
    expect(flagged.ok && flagged.flags.locationVarianceMetres).toBeGreaterThan(500);
  });

  it('maps every documented refusal reason', () => {
    const reasons: Record<string, string> = {
      format_invalide: 'wrong_checkpoint',
      mauvaise_commande: 'wrong_order',
      mauvais_coursier: 'not_assigned_courier',
      etat_invalide: 'wrong_status',
      hors_zone: 'outside_geofence',
      code_incorrect: 'wrong_order',
      code_expire: 'token_expired',
      horodatage_invalide: 'token_expired',
      position_requise: 'outside_geofence',
    };
    for (const [wire, app] of Object.entries(reasons)) {
      expect(toVerdict({ accepted: false, reason: wire })).toEqual({ ok: false, reason: app });
    }
  });
});

describe('scan payloads', () => {
  it('keeps the scanned label whole and rebuilds the reception QR from a typed code', () => {
    expect(scanPayload('pickup', 'DOC-1', 'doctoli:pickup:DOC-1')).toBe('doctoli:pickup:DOC-1');
    expect(scanPayload('reception', 'DOC-1', '123456')).toBe('doctoli:reception:DOC-1:123456');
  });

  it('gives the same capture the same UUID-shaped id, and another capture another one', () => {
    const a = scanIdOf(['pickup', 'DOC-1', 'x', '2026-11-30T10:00:00.000Z']);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(scanIdOf(['pickup', 'DOC-1', 'x', '2026-11-30T10:00:00.000Z'])).toBe(a);
    expect(scanIdOf(['pickup', 'DOC-1', 'x', '2026-11-30T10:00:01.000Z'])).not.toBe(a);
  });
});

describe('views', () => {
  it('an offer is known by its order id and carries no address', () => {
    const offer = toOffer({
      id: 'off-1',
      orderId: 'DOC-1',
      zone: 'Dixinn',
      distanceKm: 3.2,
      courierFee: 12000,
      expiresAt: '2026-11-30T10:01:30Z',
      pharmacy: { id: 'pha-kaloum', name: 'Pharmacie du Port', address: 'Kaloum', lat: 9.5, lng: -13.7 },
    });
    expect(offer).toMatchObject({ stage: 'offered', id: 'DOC-1', deliveryZone: 'Dixinn', courierFee: 12000 });
    expect('dropoff' in offer).toBe(false);
  });

  it('a mission switches to delivery only once the dropoff is there', () => {
    const pickup = toMission({ orderId: 'DOC-1', status: 'PREPARE', pharmacy: { id: 'p', name: 'P', lat: 1, lng: 2 } });
    expect(pickup.stage).toBe('pickup');
    const delivery = toMission({
      orderId: 'DOC-1',
      status: 'EN_COURS_DE_LIVRAISON',
      pharmacy: { id: 'p', name: 'P', lat: 1, lng: 2 },
      dropoff: { label: 'Villa 12', lat: 9.5, lng: -13.7, recipientFirstName: 'Diaby', proxyPhone: '+224 6•• •• •• 12' },
    });
    expect(delivery).toMatchObject({
      stage: 'delivery',
      dropoff: { description: 'Villa 12', pin: { latitude: 9.5, longitude: -13.7 }, patientFirstName: 'Diaby' },
    });
  });
});
