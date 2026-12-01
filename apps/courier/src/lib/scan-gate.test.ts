import { describe, expect, it } from 'vitest';

import { createScanGate } from './scan-gate';

describe('scan gate', () => {
  it('ignores an identical repeat but lets a different payload through', () => {
    const gate = createScanGate();
    expect(gate.accept('a')).toBe(true);
    expect(gate.accept('a')).toBe(false);
    expect(gate.accept('b')).toBe(true);
  });
  it('lets the same payload through again after retry', () => {
    const gate = createScanGate();
    gate.accept('a');
    gate.retry();
    expect(gate.accept('a')).toBe(true);
  });
  it('lets nothing through after finish', () => {
    const gate = createScanGate();
    gate.finish();
    expect(gate.accept('x')).toBe(false);
    gate.retry();
    expect(gate.accept('y')).toBe(false);
  });
});
