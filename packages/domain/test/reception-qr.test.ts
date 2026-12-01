import { describe, expect, it } from 'vitest';
import { encodeReceptionQr, parseReceptionQr } from '../src/checkpoint';

describe('reception QR', () => {
  it('round-trips', () => {
    const raw = encodeReceptionQr('DOC-4417', '123456');
    expect(raw).toBe('doctoli:reception:DOC-4417:123456');
    expect(parseReceptionQr(raw)).toEqual({ orderId: 'DOC-4417', code: '123456' });
  });
  it('rejects a wrong prefix', () => {
    expect(parseReceptionQr('doctoli:pickup:DOC-4417:123456')).toBeNull();
  });
  it('rejects a 5-digit code', () => {
    expect(parseReceptionQr('doctoli:reception:DOC-4417:12345')).toBeNull();
  });
  it('rejects a non-digit code', () => {
    expect(parseReceptionQr('doctoli:reception:DOC-4417:12345a')).toBeNull();
  });
  it('rejects extra segments and a missing order id', () => {
    expect(parseReceptionQr('doctoli:reception:DOC-4417:123456:x')).toBeNull();
    expect(parseReceptionQr('doctoli:reception::123456')).toBeNull();
  });
});
