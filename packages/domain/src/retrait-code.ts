/**
 * The 6-digit counter code for a pickup order, stable per order: the same id
 * always gives the same code, so the patient can reopen the screen and read
 * the same digits to the pharmacist. A demo stand-in for a server-issued OTP;
 * it is derived, not secret. Shared by the patient app (which shows it) and the
 * pharmacy counter (which checks it). No react-native import.
 */

const CODE_SPACE = 1_000_000;

/** FNV-1a (32-bit), then a multiplicative mix so neighbouring ids spread out. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}

export function retraitCode(orderId: string): string {
  return String(hash(`retrait:${orderId}`) % CODE_SPACE).padStart(6, '0');
}
