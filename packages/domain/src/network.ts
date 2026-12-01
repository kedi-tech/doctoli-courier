import { distanceMetres } from './checkpoint';
import type { GeoPoint } from './dto';

export type EstablishmentKind = 'hopital' | 'clinique' | 'pharmacie';

/** Day keys follow the JS convention: 0 = Sunday … 6 = Saturday. Times are "HH:MM" 24h. */
export type WeeklyHours = Record<0 | 1 | 2 | 3 | 4 | 5 | 6, Array<{ open: string; close: string }>>;

export type PartnerEstablishment = {
  id: string;
  kind: EstablishmentKind;
  name: string;
  commune: string;
  address: string;
  location: GeoPoint;
  phone: string;
  specialties: string[];
  hours: WeeklyHours;
  /** De garde: treated as open strictly before this instant. */
  onDutyUntil?: Date;
  insurerIds: string[];
};

export type NetworkFilter = {
  insurerId: string;
  kinds?: EstablishmentKind[];
  specialty?: string;
  openNow?: boolean;
  maxDistanceKm?: number;
  from?: GeoPoint;
};

const MINUTES_PER_DAY = 1440;

/** "HH:MM" to minutes since midnight; "24:00" is allowed (1440). Malformed gives null. */
function parseMinutes(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(typeof s === 'string' ? s : '');
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (min > 59) return null;
  const total = h * 60 + min;
  return total > MINUTES_PER_DAY ? null : total;
}

/**
 * Open hours, or on duty. Africa/Conakry is UTC+0 with no DST, so the UTC
 * getters give local time. A range with close < open crosses midnight: at
 * 01:00 on day D it is day D-1's range that decides. close === open means
 * closed; "00:00"-"24:00" is open all day; malformed ranges count as closed.
 */
export function isOpenAt(e: PartnerEstablishment, at: Date): boolean {
  if (e.onDutyUntil && at.getTime() < e.onDutyUntil.getTime()) return true;

  const day = at.getUTCDay();
  const yesterday = (day + 6) % 7;
  const now = at.getUTCHours() * 60 + at.getUTCMinutes();

  for (const r of e.hours[day as keyof WeeklyHours] ?? []) {
    const o = parseMinutes(r?.open);
    const c = parseMinutes(r?.close);
    if (o === null || c === null || o >= MINUTES_PER_DAY || o === c) continue;
    // Normal range, or the evening part of an overnight range.
    if (o < c ? now >= o && now < c : now >= o) return true;
  }
  // The after-midnight part of yesterday's overnight ranges.
  for (const r of e.hours[yesterday as keyof WeeklyHours] ?? []) {
    const o = parseMinutes(r?.open);
    const c = parseMinutes(r?.close);
    if (o === null || c === null || o >= MINUTES_PER_DAY) continue;
    if (c < o && now < c) return true;
  }
  return false;
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

export function filterNetwork(
  list: PartnerEstablishment[],
  f: NetworkFilter,
  now: Date,
): Array<PartnerEstablishment & { distanceKm?: number }> {
  const wantedSpecialty = f.specialty ? fold(f.specialty) : undefined;
  // A broken GPS fix (NaN) is no origin at all, rather than NaN for every distance.
  const from =
    f.from && Number.isFinite(f.from.latitude) && Number.isFinite(f.from.longitude) ? f.from : undefined;

  const out: Array<PartnerEstablishment & { distanceKm?: number }> = [];
  for (const e of list) {
    if (!e.insurerIds.includes(f.insurerId)) continue;
    if (f.kinds && f.kinds.length > 0 && !f.kinds.includes(e.kind)) continue;
    if (wantedSpecialty !== undefined && !e.specialties.some((s) => fold(s) === wantedSpecialty)) continue;
    if (f.openNow && !isOpenAt(e, now)) continue;

    if (from) {
      // Compare the rounded value, i.e. what the user sees.
      const km = Math.round((distanceMetres(from, e.location) / 1000) * 10) / 10;
      // An establishment with unusable coordinates cannot be placed in a
      // distance-sorted list: NaN would scramble the sort and the cut-off.
      if (!Number.isFinite(km)) continue;
      if (f.maxDistanceKm !== undefined && km > f.maxDistanceKm) continue;
      out.push({ ...e, distanceKm: km });
    } else {
      out.push({ ...e });
    }
  }

  return from
    ? out.sort((a, b) => (a.distanceKm as number) - (b.distanceKm as number))
    : out.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

export function directionsUrl(e: PartnerEstablishment): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${e.location.latitude},${e.location.longitude}`;
}
