import { describe, expect, it, vi } from 'vitest';

import { goBackOr } from './navigation';

function fakeRouter(canGoBack: boolean) {
  return { canGoBack: vi.fn(() => canGoBack), back: vi.fn(), replace: vi.fn() };
}

describe('goBackOr', () => {
  it('goes back when there is a screen to go back to', () => {
    const router = fakeRouter(true);
    goBackOr(router, '/(auth)/phone');
    expect(router.back).toHaveBeenCalledOnce();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('replaces with the fallback when the app was reopened on this screen (no history)', () => {
    const router = fakeRouter(false);
    goBackOr(router, '/(auth)/phone');
    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith('/(auth)/phone');
  });
});
