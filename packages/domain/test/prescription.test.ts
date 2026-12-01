import { describe, expect, it } from 'vitest';
import {
  assertRemotelyPrescribable,
  DispensingClass,
  expiryFrom,
  isExpired,
  isRemotelyPrescribable,
  type Prescription,
  type PrescriptionLine,
} from '../src/prescription';

const DAY = 24 * 60 * 60 * 1000;
const issued = new Date('2026-08-01T09:00:00Z');
const rx = (days: number): Prescription => ({
  id: 'r1',
  patientId: 'p1',
  patientName: 'Sekou Keita',
  clinicId: 'k1',
  clinicName: 'Clinique',
  prescriberName: 'Aliou Diallo',
  prescriberLicence: 'OM-1',
  issuedAt: issued,
  expiresAt: expiryFrom(issued, days),
  lines: [],
});
const line = (dispensingClass: PrescriptionLine['dispensingClass']): PrescriptionLine => ({
  id: 'l',
  label: 'Molécule 10mg',
  dispensingClass,
  posology: '1 × 3/jour',
  durationDays: 5,
});

describe('prescription', () => {
  it('expiryFrom is exactly N days later', () => {
    expect(expiryFrom(issued, 30).getTime() - issued.getTime()).toBe(30 * DAY);
  });
  it('isExpired is false at day 29 and true at day 31', () => {
    const p = rx(30);
    expect(isExpired(p, new Date(issued.getTime() + 29 * DAY))).toBe(false);
    expect(isExpired(p, new Date(issued.getTime() + 31 * DAY))).toBe(true);
  });
  it('throws for every non-remote dispensing class (liste II), allows the rest', () => {
    for (const c of Object.values(DispensingClass)) {
      const l = line(c);
      if (c === DispensingClass.LISTE_II) {
        expect(() => assertRemotelyPrescribable(l)).toThrow();
        expect(isRemotelyPrescribable(l)).toBe(false);
      } else {
        expect(() => assertRemotelyPrescribable(l)).not.toThrow();
        expect(isRemotelyPrescribable(l)).toBe(true);
      }
    }
  });
});
