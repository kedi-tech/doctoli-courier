/**
 * Idempotency keys: one per user intent, not per network attempt.
 *
 * Generate the key when the user taps "Payer" and reuse it on every retry
 * until the operation succeeds. See docs/FRONTEND-API.md §2.2.
 */
export function newIdempotencyKey(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  // React Native without a crypto polyfill: RFC 4122 v4 shape from Math.random.
  // Uniqueness, not secrecy, is what an idempotency key needs.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/**
 * Remembers a key per intent (e.g. `approve:DOC-482913`) until it is released
 * after success, so a retry after a dropped connection replays the first
 * request instead of paying twice.
 */
export class IntentKeys {
  private readonly keys = new Map<string, string>();

  keyFor(intent: string): string {
    let key = this.keys.get(intent);
    if (!key) {
      key = newIdempotencyKey();
      this.keys.set(intent, key);
    }
    return key;
  }

  release(intent: string): void {
    this.keys.delete(intent);
  }

  /** Runs `fn` with the intent's key and forgets the key once it succeeds. */
  async run<T>(intent: string, fn: (key: string) => Promise<T>): Promise<T> {
    const result = await fn(this.keyFor(intent));
    this.release(intent);
    return result;
  }
}
