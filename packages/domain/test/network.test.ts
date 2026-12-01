import { describe, expect, it } from 'vitest';
import { directionsUrl, filterNetwork, isOpenAt, type PartnerEstablishment, type WeeklyHours } from '../src/network';
import { distanceMetres } from '../src/checkpoint';

const none: WeeklyHours = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
const every = (r: Array<{ open: string; close: string }>): WeeklyHours => ({
  0: r, 1: r, 2: r, 3: r, 4: r, 5: r, 6: r,
});
// 2026-11-23 is a Monday (day 1). All times are UTC (Africa/Conakry = UTC+0).
const at = (iso: string) => new Date(iso);

function est(over: Partial<PartnerEstablishment> & { id: string }): PartnerEstablishment {
  return {
    kind: 'pharmacie',
    name: `Pharmacie Démo ${over.id}`,
    commune: 'Ratoma',
    address: 'Route du Niger',
    location: { latitude: 9.55, longitude: -13.65 },
    phone: '+224620000000',
    specialties: [],
    hours: every([{ open: '08:00', close: '20:00' }]),
    insurerIds: ['ins-mdc'],
    ...over,
  };
}

describe('isOpenAt', () => {
  const e = (hours: WeeklyHours, onDutyUntil?: Date) => est({ id: 'x', hours, onDutyUntil });

  it('is open within hours and closed outside', () => {
    const p = e(every([{ open: '08:00', close: '20:00' }]));
    expect(isOpenAt(p, at('2026-11-23T08:00:00Z'))).toBe(true);
    expect(isOpenAt(p, at('2026-11-23T19:59:00Z'))).toBe(true);
    expect(isOpenAt(p, at('2026-11-23T20:00:00Z'))).toBe(false);
    expect(isOpenAt(p, at('2026-11-23T23:00:00Z'))).toBe(false);
  });
  it('is open at 01:00 on a range crossing midnight, decided by the previous day', () => {
    const hours: WeeklyHours = { ...none, 0: [{ open: '20:00', close: '02:00' }] }; // Sunday night
    expect(isOpenAt(e(hours), at('2026-11-23T01:00:00Z'))).toBe(true); // Monday 01:00
    expect(isOpenAt(e(hours), at('2026-11-23T02:00:00Z'))).toBe(false); // close is exclusive
    expect(isOpenAt(e(hours), at('2026-11-22T21:00:00Z'))).toBe(true); // Sunday 21:00
    expect(isOpenAt(e(hours), at('2026-11-22T01:00:00Z'))).toBe(false); // Sunday 01:00: Saturday has none
  });
  it('wraps Saturday to Sunday', () => {
    const hours: WeeklyHours = { ...none, 6: [{ open: '22:00', close: '03:00' }] };
    expect(isOpenAt(e(hours), at('2026-11-22T01:00:00Z'))).toBe(true);
  });
  it('treats close === open as closed', () => {
    expect(isOpenAt(e(every([{ open: '08:00', close: '08:00' }])), at('2026-11-23T08:00:00Z'))).toBe(false);
  });
  it('supports 00:00-24:00 as open all day', () => {
    const p = e(every([{ open: '00:00', close: '24:00' }]));
    expect(isOpenAt(p, at('2026-11-23T00:00:00Z'))).toBe(true);
    expect(isOpenAt(p, at('2026-11-23T23:59:00Z'))).toBe(true);
  });
  it('never throws on malformed ranges and treats them as closed', () => {
    for (const r of [
      { open: 'abc', close: '20:00' },
      { open: '08:00', close: '' },
      { open: '25:00', close: '26:00' },
      { open: '08:60', close: '20:00' },
      { open: '8h', close: '20h' },
      { open: '24:00', close: '25:00' },
    ]) {
      expect(() => isOpenAt(e(every([r])), at('2026-11-23T12:00:00Z'))).not.toThrow();
      expect(isOpenAt(e(every([r])), at('2026-11-23T12:00:00Z'))).toBe(false);
    }
  });
  it('is open while on duty, strictly before onDutyUntil', () => {
    const p = e(none, at('2026-11-24T06:00:00Z'));
    expect(isOpenAt(p, at('2026-11-23T23:00:00Z'))).toBe(true);
    expect(isOpenAt(p, at('2026-11-24T05:59:59Z'))).toBe(true);
    expect(isOpenAt(p, at('2026-11-24T06:00:00Z'))).toBe(false);
  });
});

describe('filterNetwork', () => {
  const from = { latitude: 9.5092, longitude: -13.7122 }; // Kaloum
  const kaloum = est({
    id: 'kal', kind: 'hopital', name: 'Hôpital Démo Kaloum', commune: 'Kaloum',
    location: { latitude: 9.511, longitude: -13.712 }, specialties: ['Cardiologie', 'Pédiatrie'],
  });
  const dixinn = est({
    id: 'dix', kind: 'clinique', name: 'Clinique Démo Dixinn', commune: 'Dixinn',
    location: { latitude: 9.54, longitude: -13.68 }, specialties: ['Gynécologie'],
  });
  const ratoma = est({
    id: 'rat', name: 'Pharmacie Démo Ratoma', commune: 'Ratoma', location: { latitude: 9.6, longitude: -13.62 },
  });
  const matam = est({
    id: 'mat', name: 'Pharmacie Démo Matam', commune: 'Matam', insurerIds: ['ins-adk'],
    location: { latitude: 9.512, longitude: -13.71 },
  });
  const matoto = est({
    id: 'mto', name: 'Alpha Pharmacie Démo Matoto', commune: 'Matoto',
    location: { latitude: 9.58, longitude: -13.6 }, insurerIds: ['ins-mdc', 'ins-adk'],
  });
  const list = [ratoma, matam, dixinn, matoto, kaloum];
  const ids = (r: Array<{ id: string }>) => r.map((x) => x.id);
  const now = at('2026-11-23T12:00:00Z');

  it('never returns an establishment outside the insurer network', () => {
    expect(ids(filterNetwork(list, { insurerId: 'ins-mdc' }, now))).not.toContain('mat');
    expect(ids(filterNetwork(list, { insurerId: 'ins-adk' }, now)).sort()).toEqual(['mat', 'mto']);
  });
  it('filters by kinds, with empty or undefined meaning all', () => {
    expect(ids(filterNetwork(list, { insurerId: 'ins-mdc', kinds: ['hopital'] }, now))).toEqual(['kal']);
    expect(filterNetwork(list, { insurerId: 'ins-mdc', kinds: [] }, now)).toHaveLength(4);
    expect(filterNetwork(list, { insurerId: 'ins-mdc' }, now)).toHaveLength(4);
  });
  it('matches specialty ignoring case and accents', () => {
    expect(ids(filterNetwork(list, { insurerId: 'ins-mdc', specialty: 'cardiologie' }, now))).toEqual(['kal']);
    expect(ids(filterNetwork(list, { insurerId: 'ins-mdc', specialty: 'PEDIATRIE' }, now))).toEqual(['kal']);
    expect(ids(filterNetwork(list, { insurerId: 'ins-mdc', specialty: 'gynecologie' }, now))).toEqual(['dix']);
    expect(filterNetwork(list, { insurerId: 'ins-mdc', specialty: 'oncologie' }, now)).toEqual([]);
  });
  it('openNow excludes a pharmacy closed at 23:00 unless on duty', () => {
    const late = at('2026-11-23T23:00:00Z');
    const duty = est({ id: 'duty', onDutyUntil: at('2026-11-24T06:00:00Z') });
    expect(ids(filterNetwork([ratoma, duty], { insurerId: 'ins-mdc', openNow: true }, late))).toEqual(['duty']);
    expect(ids(filterNetwork([ratoma, duty], { insurerId: 'ins-mdc', openNow: true }, now)).sort()).toEqual([
      'duty',
      'rat',
    ]);
  });
  it('sorts ascending by distance with from, and rounds to 1 decimal', () => {
    const res = filterNetwork(list, { insurerId: 'ins-mdc', from }, now);
    expect(ids(res)).toEqual(['kal', 'dix', 'rat', 'mto']);
    const d = res.map((r) => r.distanceKm as number);
    expect([...d].sort((a, b) => a - b)).toEqual(d);
    for (const r of res) {
      expect(r.distanceKm).toBe(Math.round((distanceMetres(from, r.location) / 1000) * 10) / 10);
    }
  });
  it('excludes an establishment whose distance is not a finite number', () => {
    const broken = est({ id: 'nan', name: 'Pharmacie Démo Sans GPS', location: { latitude: Number.NaN, longitude: -13.7 } });
    const res = filterNetwork([...list, broken], { insurerId: 'ins-mdc', from }, now);
    expect(ids(res)).toEqual(['kal', 'dix', 'rat', 'mto']);
    for (const r of res) expect(Number.isFinite(r.distanceKm)).toBe(true);
  });
  it('treats a non-finite origin as no origin', () => {
    const res = filterNetwork(list, { insurerId: 'ins-mdc', from: { latitude: Number.NaN, longitude: 0 } }, now);
    expect(res).toHaveLength(4);
    for (const r of res) expect(r.distanceKm).toBeUndefined();
  });
  it('applies the maxDistanceKm cut-off with from', () => {
    const all = filterNetwork(list, { insurerId: 'ins-mdc', from }, now);
    const cut = all[1].distanceKm as number;
    const res = filterNetwork(list, { insurerId: 'ins-mdc', from, maxDistanceKm: cut }, now);
    expect(ids(res)).toEqual(ids(all.slice(0, 2)));
  });
  it('ignores maxDistanceKm without from and leaves distanceKm undefined', () => {
    const res = filterNetwork(list, { insurerId: 'ins-mdc', maxDistanceKm: 0.001 }, now);
    expect(res).toHaveLength(4);
    for (const r of res) expect(r.distanceKm).toBeUndefined();
  });
  it('sorts by name (fr) without from', () => {
    const res = filterNetwork(list, { insurerId: 'ins-mdc' }, now);
    const names = res.map((r) => r.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'fr')));
    expect(res[0].id).toBe('mto');
  });
  it('does not mutate the input', () => {
    const copy = [...list];
    const snapshot = JSON.stringify(list);
    filterNetwork(list, { insurerId: 'ins-mdc', from }, now);
    expect(list).toEqual(copy);
    expect(JSON.stringify(list)).toBe(snapshot);
    expect(list.every((x) => !('distanceKm' in x))).toBe(true);
  });
});

describe('directionsUrl', () => {
  it('builds the exact Google Maps URL with full precision', () => {
    const e = est({ id: 'u', location: { latitude: 9.509167, longitude: -13.712222 } });
    expect(directionsUrl(e)).toBe('https://www.google.com/maps/dir/?api=1&destination=9.509167,-13.712222');
  });
});
