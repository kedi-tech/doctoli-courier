import { describe, expect, it } from 'vitest';
import { canTransition, isTerminal, OrderStatus } from '../src/order';

describe('order state machine', () => {
  it('allows PREPARE -> EN_COURS_DE_LIVRAISON', () => {
    expect(canTransition('PREPARE', 'EN_COURS_DE_LIVRAISON')).toBe(true);
  });
  it('cannot skip the checkpoints', () => {
    expect(canTransition('EN_ATTENTE', 'LIVRE')).toBe(false);
  });
  it('delivered is terminal', () => {
    expect(canTransition('LIVRE', 'EN_COURS_DE_LIVRAISON')).toBe(false);
  });
  it('failed delivery can be returned; RETOURNEE is terminal', () => {
    expect(canTransition('LIVRAISON_ECHOUEE', 'RETOURNEE')).toBe(true);
    expect(isTerminal(OrderStatus.RETOURNEE)).toBe(true);
  });
});
