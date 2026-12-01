import { describe, expect, it } from 'vitest';

import { singleFlight } from './single-flight';

describe('singleFlight', () => {
  it('runs the task once for two calls in the same tick', async () => {
    let calls = 0;
    const run = singleFlight(async () => {
      calls += 1;
      return 'ok';
    });
    const [a, b] = await Promise.all([run(), run()]);
    expect(calls).toBe(1);
    expect([a, b]).toEqual(['ok', undefined]);
  });

  it('allows a new call once the first has finished, even after a failure', async () => {
    let calls = 0;
    const run = singleFlight(async () => {
      calls += 1;
      if (calls === 1) throw new Error('boom');
      return calls;
    });
    await expect(run()).rejects.toThrow('boom');
    expect(await run()).toBe(2);
  });
});
