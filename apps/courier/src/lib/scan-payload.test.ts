import { describe, expect, it } from 'vitest';

import { encodeReceptionQr } from '@doctoli/domain/checkpoint';

import { courierBadgePayload, parsePickupPayload, receptionCodeFromScan } from './scan-payload';

describe('scan payloads', () => {
  it('encodes the courier badge', () => {
    expect(courierBadgePayload('crs-keita')).toBe('doctoli:courier:crs-keita');
  });
  it('parses a pickup label and rejects anything else', () => {
    expect(parsePickupPayload('doctoli:pickup:ord-1')?.orderId).toBe('ord-1');
    expect(parsePickupPayload('doctoli:courier:crs-keita')).toBeNull();
    expect(parsePickupPayload('doctoli:pickup:')).toBeNull();
  });
});

describe('receptionCodeFromScan', () => {
  it('accepts the reception QR of this mission and yields its code', () => {
    expect(receptionCodeFromScan(encodeReceptionQr('DOC-4417', '123456'), 'DOC-4417')).toEqual({
      ok: true,
      code: '123456',
    });
  });

  it('rejects the reception QR of another order', () => {
    expect(receptionCodeFromScan(encodeReceptionQr('DOC-9999', '123456'), 'DOC-4417')).toEqual({
      ok: false,
    });
  });

  it('rejects the old JSON payload and anything malformed', () => {
    const json = JSON.stringify({ checkpoint: 'reception', orderId: 'DOC-4417', nonce: '1', exp: 1 });
    expect(receptionCodeFromScan(json, 'DOC-4417')).toEqual({ ok: false });
    expect(receptionCodeFromScan('doctoli:pickup:DOC-4417', 'DOC-4417')).toEqual({ ok: false });
  });
});
