import { describe, expect, it } from 'vitest';
import { assertTransitionFor, canTransition, canTransitionFor, InvalidTransitionError } from '../src/order';

describe('fulfilment-aware transitions', () => {
  it('retrait: PREPARE -> LIVRE allowed, PREPARE -> EN_COURS_DE_LIVRAISON refused', () => {
    expect(canTransitionFor('retrait', 'PREPARE', 'LIVRE')).toBe(true);
    expect(canTransitionFor('retrait', 'PREPARE', 'EN_COURS_DE_LIVRAISON')).toBe(false);
  });
  it('livraison: PREPARE -> LIVRE refused, PREPARE -> EN_COURS_DE_LIVRAISON allowed', () => {
    expect(canTransitionFor('livraison', 'PREPARE', 'LIVRE')).toBe(false);
    expect(canTransitionFor('livraison', 'PREPARE', 'EN_COURS_DE_LIVRAISON')).toBe(true);
  });
  it('other pairs delegate to canTransition', () => {
    expect(canTransitionFor('retrait', 'EN_ATTENTE', 'PREPARE')).toBe(true);
    expect(canTransitionFor('livraison', 'EN_ATTENTE', 'LIVRE')).toBe(false);
    expect(canTransitionFor('retrait', 'PREPARE', 'ANNULEE_PATIENT')).toBe(true);
  });
  it('the generic table is unchanged: PREPARE -> LIVRE stays false', () => {
    expect(canTransition('PREPARE', 'LIVRE')).toBe(false);
  });
  it('assertTransitionFor throws InvalidTransitionError', () => {
    expect(() => assertTransitionFor('livraison', 'PREPARE', 'LIVRE')).toThrow(InvalidTransitionError);
    expect(() => assertTransitionFor('retrait', 'PREPARE', 'LIVRE')).not.toThrow();
  });
});
