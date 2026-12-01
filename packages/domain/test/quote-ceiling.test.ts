import { describe, expect, it } from 'vitest';
import type { Beneficiary } from '../src/coverage';
import { bps, gnf, NOT_COVERED } from '../src/money';
import { formularyLine, preAuthorise, type FormularyEntry } from '../src/pre-authorisation';
import { rateDiffersFromFormulary, totalQuote, type Quote, type QuoteLine } from '../src/quote';

const titulaire: Beneficiary = {
  id: 'MDC-2026-00417-0',
  fullName: 'Diaby Ibrahim',
  relation: 'titulaire',
  coverageRateBps: bps(8000),
};

const formulary: FormularyEntry[] = [
  { catalogueItemId: 'cat-amox', covered: true },
  { catalogueItemId: 'cat-para', covered: true, rateBps: bps(7999) },
  { catalogueItemId: 'cat-insu', covered: true, requiresPriorAuthorisation: true },
  { catalogueItemId: 'cat-vita', covered: false },
];

const at = new Date('2026-11-20T10:00:00Z');

function quoteOf(items: Array<{ catalogueItemId: string; amount: number }>): Quote {
  const lines: QuoteLine[] = items.map((item, index) => ({
    id: `l${index}`,
    label: item.catalogueItemId,
    quantity: 1,
    unitPrice: gnf(item.amount),
    ...formularyLine(item.catalogueItemId, formulary, titulaire),
  }));
  return { lines, deliveryFee: gnf(15_000), expiresAt: at };
}

describe('totalQuote with the remaining ceiling', () => {
  const items = [
    { catalogueItemId: 'cat-amox', amount: 25_000 },
    { catalogueItemId: 'cat-para', amount: 15_001 },
    { catalogueItemId: 'cat-insu', amount: 7_000 },
    { catalogueItemId: 'cat-vita', amount: 3_000 },
    { catalogueItemId: 'cat-amox', amount: 9_999 },
  ];

  it('matches preAuthorise for the same lines, beneficiary and remaining ceiling', () => {
    for (const remaining of [0, 1, 10_000, 30_000, 2_000_000]) {
      const totals = totalQuote(quoteOf(items), { remaining: gnf(remaining) });
      const pre = preAuthorise(
        items.map((i) => ({ catalogueItemId: i.catalogueItemId, amount: gnf(i.amount) })),
        formulary,
        titulaire,
        gnf(remaining),
      );
      expect(totals.insurerShare).toBe(pre.insurerTotal);
      expect(totals.patientShare).toBe(pre.patientTotal);
      expect(totals.patientPaysNow).toBe(pre.patientTotal + 15_000);
    }
  });

  it('bills the insurer nothing once consumption is past the ceiling', () => {
    const totals = totalQuote(quoteOf(items), { remaining: gnf(0) });
    expect(totals.insurerShare).toBe(0);
    expect(totals.patientShare).toBe(totals.medicines);
  });

  it('exhausts the ceiling line by line, the patient absorbing the rest', () => {
    // amox 25 000 × 80 % = 20 000 (10 000 left); para 15 001 × 79,99 % = 11 999,
    // capped at 10 000; the second amox finds nothing left.
    const totals = totalQuote(quoteOf(items), { remaining: gnf(30_000) });
    expect(totals.insurerShare).toBe(30_000);
    expect(totals.medicines).toBe(60_000);
    expect(totals.patientShare).toBe(30_000);
  });

  it('a pending accord préalable consumes nothing', () => {
    const totals = totalQuote(quoteOf([{ catalogueItemId: 'cat-insu', amount: 7_000 }, { catalogueItemId: 'cat-amox', amount: 10_000 }]), {
      remaining: gnf(8_000),
    });
    expect(totals.insurerShare).toBe(8_000);
  });

  it('without a ceiling, keeps the uncapped split', () => {
    expect(totalQuote(quoteOf(items)).insurerShare).toBe(20_000 + 11_999 + 7_999);
  });

  it('a refused line consumes no ceiling', () => {
    const quote = quoteOf([
      { catalogueItemId: 'cat-amox', amount: 50_000 },
      { catalogueItemId: 'cat-amox', amount: 10_000 },
    ]);
    quote.lines[0] = { ...quote.lines[0]!, refusedByPatient: true };
    expect(totalQuote(quote, { remaining: gnf(8_000) }).insurerShare).toBe(8_000);
  });
});

describe('formulary snapshot on a line', () => {
  it('takes the entry rate, else the beneficiary rate, else not covered', () => {
    expect(formularyLine('cat-amox', formulary, titulaire)).toEqual({
      catalogueItemId: 'cat-amox',
      coverageRate: bps(8000),
      formularyRate: bps(8000),
      requiresPriorAuthorisation: false,
    });
    expect(formularyLine('cat-para', formulary, titulaire).formularyRate).toBe(7999);
    expect(formularyLine('cat-vita', formulary, titulaire).formularyRate).toBe(NOT_COVERED);
    expect(formularyLine('cat-unknown', formulary, titulaire).formularyRate).toBe(NOT_COVERED);
    expect(formularyLine('cat-insu', formulary, titulaire).requiresPriorAuthorisation).toBe(true);
  });

  it('flags a pharmacist rate that differs from the snapshot', () => {
    const line: QuoteLine = { id: 'l', label: 'x', quantity: 1, unitPrice: gnf(1), ...formularyLine('cat-amox', formulary, titulaire) };
    expect(rateDiffersFromFormulary(line)).toBe(false);
    expect(rateDiffersFromFormulary({ ...line, coverageRate: bps(10_000) })).toBe(true);
    // No snapshot (a direct basket, or a line typed by hand): nothing to compare against.
    expect(rateDiffersFromFormulary({ ...line, formularyRate: undefined, coverageRate: bps(10_000) })).toBe(false);
  });
});
