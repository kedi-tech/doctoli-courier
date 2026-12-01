/**
 * Small display helpers for the wallet and profile screens.
 *
 * Conakry is UTC+0 all year, so UTC accessors are the local clock: no Intl or
 * time-zone data is needed, which keeps these identical on every device.
 */

/** "620114477" or "+224 620 11 44 77" → "620 11 44 77". Anything else is returned as typed. */
export function formatPhoneGroups(phone: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('224')) digits = digits.slice(3);
  const m = /^(\d{3})(\d{2})(\d{2})(\d{2})$/.exec(digits);
  return m ? `${m[1]} ${m[2]} ${m[3]} ${m[4]}` : phone;
}

/** HH:mm on the Conakry (UTC+0) clock. */
export function formatTimeHHmm(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

/** Whether `date` falls on the same Conakry (UTC+0) calendar day as `nowMs`. */
export function isSameUtcDay(date: Date, nowMs: number): boolean {
  const a = date;
  const b = new Date(nowMs);
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}
