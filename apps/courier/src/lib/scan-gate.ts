/**
 * Stops a camera that decodes the same QR on every frame from submitting it in
 * a loop. A payload is handled once; the same payload is ignored until the
 * courier retries or scans something different. After `finish` nothing passes.
 */
export function createScanGate() {
  let last: string | undefined;
  let finished = false;
  return {
    accept(payload: string): boolean {
      if (finished || payload === last) return false;
      last = payload;
      return true;
    },
    /** "Réessayer": the same payload may be handled again. */
    retry() {
      last = undefined;
    },
    /** Success or queued: set synchronously, before any state update lands. */
    finish() {
      finished = true;
    },
    isFinished: () => finished,
  };
}
