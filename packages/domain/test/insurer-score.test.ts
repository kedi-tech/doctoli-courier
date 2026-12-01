import { describe, expect, it } from 'vitest';
import { insurerScore, type SettledClaim } from '../src/insurer-score';

const day = 86_400_000;
const t0 = new Date('2026-01-01T00:00:00Z');
const at = (d: number) => new Date(t0.getTime() + d * day);
const claim = (o: Partial<SettledClaim> = {}): SettledClaim => ({
  insurerId: 'ins-mdc',
  submittedAt: t0,
  rejected: false,
  ...o,
});

describe('insurerScore', () => {
  it('no paid claims -> averageDaysToPay null', () => {
    const s = insurerScore('ins-mdc', [claim(), claim({ decidedAt: at(1) })]);
    expect(s.averageDaysToPay).toBeNull();
    expect(s.sample).toBe(2);
  });
  it('1 rejected of 4 decided -> 25', () => {
    const cs = [
      claim({ decidedAt: at(1), paidAt: at(2) }),
      claim({ decidedAt: at(1), paidAt: at(3) }),
      claim({ decidedAt: at(1), paidAt: at(4) }),
      claim({ decidedAt: at(1), rejected: true }),
    ];
    expect(insurerScore('ins-mdc', cs).rejectionRatePct).toBe(25);
  });
  it('averages days to pay to 1 decimal', () => {
    const cs = [claim({ paidAt: at(2) }), claim({ paidAt: at(5) }), claim({ paidAt: at(6) })];
    expect(insurerScore('ins-mdc', cs).averageDaysToPay).toBe(4.3);
  });
  it('rate is 0 with no decided claims', () => {
    expect(insurerScore('ins-mdc', [claim()]).rejectionRatePct).toBe(0);
  });
  it('filters by insurer', () => {
    const s = insurerScore('ins-adk', [
      claim(),
      claim({ insurerId: 'ins-adk', paidAt: at(2), decidedAt: at(1) }),
    ]);
    expect(s).toEqual({ insurerId: 'ins-adk', averageDaysToPay: 2, rejectionRatePct: 0, sample: 1 });
  });
});
