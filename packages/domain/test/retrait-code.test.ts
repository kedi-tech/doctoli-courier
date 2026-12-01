import { describe, expect, it } from 'vitest';

import { retraitCode } from '../src/retrait-code';

describe('retraitCode', () => {
  it('is six digits', () => {
    expect(retraitCode('DOC-4417')).toMatch(/^\d{6}$/);
  });

  it('is the same for the same order', () => {
    expect(retraitCode('DOC-4417')).toBe(retraitCode('DOC-4417'));
  });

  it('differs between orders', () => {
    const ids = Array.from({ length: 50 }, (_, i) => `DOC-${4417 + i}`);
    expect(new Set(ids.map(retraitCode)).size).toBe(ids.length);
  });

  it('keeps the exact digits the patient app has always shown', () => {
    // Pinned so the counter and the patient's phone can never drift apart.
    expect(retraitCode('DOC-4417')).toBe('535179');
    expect(retraitCode('DOC-4421')).toBe('728859');
  });
});
