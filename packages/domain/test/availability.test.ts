import { describe, expect, it } from 'vitest';
import { prescriptionAvailability } from '../src/availability';

describe('prescriptionAvailability', () => {
  it('is complete when wanted is empty', () => {
    expect(prescriptionAvailability([], new Set())).toEqual({ availability: 'complete', missing: [] });
  });
  it('is complete when everything is in stock', () => {
    expect(prescriptionAvailability(['a', 'b'], new Set(['a', 'b', 'c']))).toEqual({
      availability: 'complete',
      missing: [],
    });
  });
  it('is partielle with the missing ids in first-seen order', () => {
    expect(prescriptionAvailability(['z', 'a', 'b'], new Set(['a']))).toEqual({
      availability: 'partielle',
      missing: ['z', 'b'],
    });
  });
  it('is aucune when nothing is in stock', () => {
    expect(prescriptionAvailability(['a', 'b'], new Set(['x']))).toEqual({
      availability: 'aucune',
      missing: ['a', 'b'],
    });
  });
  it('counts a duplicated wanted item once', () => {
    expect(prescriptionAvailability(['a', 'a', 'b', 'b'], new Set(['a']))).toEqual({
      availability: 'partielle',
      missing: ['b'],
    });
    expect(prescriptionAvailability(['a', 'a'], new Set())).toEqual({ availability: 'aucune', missing: ['a'] });
  });
});
