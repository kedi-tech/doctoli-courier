/**
 * JSON carries dates as ISO-8601 strings; the domain types carry `Date`.
 *
 * `reviveDates` walks a response and turns every ISO timestamp string into a
 * Date, so a view parsed from the server satisfies the same type the mock
 * returned. Only full timestamps are converted (`2026-11-26T10:42:33.491Z`);
 * a bare `2027-06-30` stays a string, since a calendar day is not an instant.
 */

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

export function reviveDates<T>(value: T): T {
  if (typeof value === 'string') {
    return (ISO_INSTANT.test(value) ? new Date(value) : value) as T;
  }
  if (Array.isArray(value)) return value.map(reviveDates) as T;
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = reviveDates(v);
    return out as T;
  }
  return value;
}
