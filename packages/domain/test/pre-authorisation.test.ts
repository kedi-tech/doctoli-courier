import { describe, expect, it } from 'vitest';
import { bps, gnf } from '../src/money';
import type { Beneficiary } from '../src/coverage';
import { preAuthorise, type FormularyEntry } from '../src/pre-authorisation';

const titulaire: Beneficiary = {
  id: 'ben-1',
  fullName: 'Diaby Ibrahim',
  relation: 'titulaire',
  coverageRateBps: bps(8000),
};
const child: Beneficiary = { id: 'ben-2', fullName: 'Aliou Diallo', relation: 'enfant', coverageRateBps: bps(5000) };

const formulary: FormularyEntry[] = [
  { catalogueItemId: 'cat-amox', covered: true },
  { catalogueItemId: 'cat-para', covered: true, rateBps: bps(7999) },
  { catalogueItemId: 'cat-insu', covered: true, requiresPriorAuthorisation: true },
  { catalogueItemId: 'cat-vita', covered: false },
];

function expectExact(result: ReturnType<typeof preAuthorise>, amounts: number[]) {
  const sum = amounts.reduce((s, a) => s + a, 0);
  expect(result.insurerTotal + result.patientTotal).toBe(sum);
  for (const line of result.lines) {
    expect(Number.isInteger(line.insurerShare)).toBe(true);
    expect(Number.isInteger(line.patientShare)).toBe(true);
  }
  expect(result.lines.reduce((s, l) => s + l.insurerShare, 0)).toBe(result.insurerTotal);
  expect(result.lines.reduce((s, l) => s + l.patientShare, 0)).toBe(result.patientTotal);
}

describe('preAuthorise', () => {
  it('consumes the ceiling line by line and runs out on the second line', () => {
    const lines = [
      { catalogueItemId: 'cat-amox', amount: gnf(25_000) }, // 8000 bps → 20 000; 30 000 → 10 000 left
      { catalogueItemId: 'cat-para', amount: gnf(15_001) }, // 7999 bps → 11 999, capped at 10 000
      { catalogueItemId: 'cat-amox', amount: gnf(9_999) }, // ceiling exhausted → 0
    ];
    const result = preAuthorise(lines, formulary, titulaire, gnf(30_000));
    expect(result.lines.map((l) => [l.insurerShare, l.patientShare])).toEqual([
      [20_000, 5_000],
      [10_000, 5_001],
      [0, 9_999],
    ]);
    expect(result.insurerTotal).toBe(30_000);
    expect(result.patientTotal).toBe(20_000);
    expectExact(result, [25_000, 15_001, 9_999]);
  });

  it('falls back to the beneficiary rate when the entry has none', () => {
    const result = preAuthorise([{ catalogueItemId: 'cat-amox', amount: gnf(10_000) }], formulary, child, gnf(1e6));
    expect(result.lines[0]).toEqual({
      catalogueItemId: 'cat-amox',
      covered: true,
      requiresPriorAuthorisation: false,
      insurerShare: 5_000,
      patientShare: 5_000,
    });
  });

  it('makes the patient pay in full for a line missing from the formulary or not covered', () => {
    const result = preAuthorise(
      [
        { catalogueItemId: 'cat-inconnu', amount: gnf(4_000) },
        { catalogueItemId: 'cat-vita', amount: gnf(3_000) },
      ],
      formulary,
      titulaire,
      gnf(1e6),
    );
    expect(result.lines).toEqual([
      {
        catalogueItemId: 'cat-inconnu',
        covered: false,
        requiresPriorAuthorisation: false,
        insurerShare: 0,
        patientShare: 4_000,
      },
      {
        catalogueItemId: 'cat-vita',
        covered: false,
        requiresPriorAuthorisation: false,
        insurerShare: 0,
        patientShare: 3_000,
      },
    ]);
    expectExact(result, [4_000, 3_000]);
  });

  it('holds a prior-authorisation line at insurer 0 without consuming the ceiling', () => {
    const result = preAuthorise(
      [
        { catalogueItemId: 'cat-insu', amount: gnf(50_000) },
        { catalogueItemId: 'cat-amox', amount: gnf(10_000) },
      ],
      formulary,
      titulaire,
      gnf(8_000),
    );
    expect(result.lines[0]).toEqual({
      catalogueItemId: 'cat-insu',
      covered: true,
      requiresPriorAuthorisation: true,
      insurerShare: 0,
      patientShare: 50_000,
    });
    expect(result.lines[1].insurerShare).toBe(8_000);
    expectExact(result, [50_000, 10_000]);
  });

  it('uses the first formulary entry when an item is listed twice', () => {
    const dup: FormularyEntry[] = [
      { catalogueItemId: 'cat-amox', covered: true, rateBps: bps(10_000) },
      { catalogueItemId: 'cat-amox', covered: false },
    ];
    const result = preAuthorise([{ catalogueItemId: 'cat-amox', amount: gnf(1_000) }], dup, child, gnf(1e6));
    expect(result.lines[0].insurerShare).toBe(1_000);
  });

  it('returns zero totals for no lines', () => {
    expect(preAuthorise([], formulary, child, gnf(0))).toEqual({ lines: [], insurerTotal: 0, patientTotal: 0 });
  });
});
