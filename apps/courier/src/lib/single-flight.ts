/**
 * Runs `task` unless a previous call is still in flight; a second call made in
 * the same frame gets `undefined` and does nothing. The flag is a plain
 * variable, set synchronously, so it holds where React state (applied on the
 * next render) would let a double tap through.
 */
export function singleFlight<A extends unknown[], R>(
  task: (...args: A) => Promise<R>,
): (...args: A) => Promise<R | undefined> {
  let inFlight = false;
  return async (...args) => {
    if (inFlight) return undefined;
    inFlight = true;
    try {
      return await task(...args);
    } finally {
      inFlight = false;
    }
  };
}
