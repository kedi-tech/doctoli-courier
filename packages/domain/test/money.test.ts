import { describe, expect, it } from 'vitest';
import { bps, formatGnf, gnf, splitCovered } from '../src/money';
import { effectiveCoveragePercent, totalQuote, type Quote } from '../src/quote';

const quote: Quote = {
  lines: [
    { id: 'l1', label: 'Amoxicilline 500mg', quantity: 2, unitPrice: gnf(30_000), coverageRate: bps(8000) },
    { id: 'l2', label: 'Paracétamol 1g', quantity: 1, unitPrice: gnf(40_000), coverageRate: bps(8000) },
  ],
  deliveryFee: gnf(15_000),
  expiresAt: new Date(Date.now() + 3_600_000),
};

describe('money and quote totals', () => {
  it('running example: 100 000 split 20/80 with 15 000 delivery', () => {
    const t = totalQuote(quote);
    expect(t.medicines).toBe(100_000);
    expect(t.patientShare).toBe(20_000);
    expect(t.insurerShare).toBe(80_000);
    expect(t.patientPaysNow).toBe(35_000);
    expect(t.patientShare + t.insurerShare).toBe(t.medicines);
    expect(effectiveCoveragePercent(t)).toBe(80);
    expect(formatGnf(t.patientPaysNow)).toContain('35');
  });

  it('an uncovered line falls entirely to the patient', () => {
    const mixed = totalQuote({
      ...quote,
      lines: [...quote.lines, { id: 'l3', label: 'Vitamine C', quantity: 1, unitPrice: gnf(10_000), coverageRate: bps(0) }],
    });
    expect(mixed.medicines).toBe(110_000);
    expect(mixed.insurerShare).toBe(80_000);
    expect(mixed.patientShare).toBe(30_000);
    expect(effectiveCoveragePercent(mixed)).toBe(73);
  });

  it('an uninsured patient pays the whole bill', () => {
    const u = totalQuote({ ...quote, lines: quote.lines.map((l) => ({ ...l, coverageRate: bps(0) })) });
    expect(u.insurerShare).toBe(0);
    expect(u.patientShare).toBe(100_000);
    expect(u.patientPaysNow).toBe(115_000);
    expect(effectiveCoveragePercent(u)).toBe(0);
  });

  it('a line awaiting accord préalable is not billable to the insurer', () => {
    const p = totalQuote({ ...quote, lines: [{ ...quote.lines[0]!, requiresPriorAuthorisation: true }, quote.lines[1]!] });
    expect(p.insurerShare).toBe(32_000);
    expect(p.patientShare).toBe(68_000);
    expect(p.patientShare + p.insurerShare).toBe(p.medicines);
  });

  it('a refused line contributes nothing', () => {
    const r = totalQuote({ ...quote, lines: [quote.lines[0]!, { ...quote.lines[1]!, refusedByPatient: true }] });
    expect(r.medicines).toBe(60_000);
    expect(r.patientShare + r.insurerShare).toBe(60_000);
  });

  it('rounding never loses or invents a franc', () => {
    for (const total of [1, 7, 33, 999, 100_001, 123_457]) {
      for (const rate of [0, 1, 3333, 6667, 8000, 10_000]) {
        const s = splitCovered(gnf(total), bps(rate));
        expect(s.patient + s.insurer).toBe(total);
        expect(Number.isInteger(s.patient) && Number.isInteger(s.insurer)).toBe(true);
      }
    }
  });
});

describe('formatGnf exact output', () => {
  it('groups thousands with a regular-width non-breaking space (U+00A0)', () => {
    expect(formatGnf(gnf(20_000))).toBe('20 000 GNF');
  });
});
