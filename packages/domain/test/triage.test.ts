import { describe, expect, it } from 'vitest';
import { detectRedFlags, requiresInPersonCare, type ConsultationRequest } from '../src/clinic-consultation';

// One realistic phrasing per red-flag code defined in clinic-consultation.ts.
const SAMPLES: Record<string, string> = {
  douleur_thoracique: 'J’ai une douleur dans la poitrine depuis ce matin',
  dyspnee: 'j’arrive pas à respirer depuis hier',
  signes_avc: 'j’ai la bouche qui tombe d’un côté',
  saignement: 'je saigne beaucoup et ça arrête pas',
  grossesse_saignement: 'je suis enceinte et je saigne',
  nourrisson: 'mon bébé a 2 mois et de la fièvre',
  convulsion: 'mon fils a eu une convulsion',
  deshydratation_severe: 'elle a les yeux creux et la diarrhée',
};

function request(description: string, extra: Partial<ConsultationRequest> = {}): ConsultationRequest {
  return {
    id: 'c1',
    clinicId: 'k1',
    createdAt: new Date(),
    patient: { id: 'p1', fullName: 'Diaby Ibrahim', dateOfBirth: new Date('1990-01-01'), phone: '620000000', coverageRateBps: 0 },
    description,
    durationDays: 1,
    severity: 'legere',
    attachmentUris: [],
    status: 'NOUVELLE',
    ...extra,
  } as ConsultationRequest;
}

describe('triage', () => {
  for (const [code, text] of Object.entries(SAMPLES)) {
    it(`flags ${code}`, () => {
      const flags = detectRedFlags(text);
      expect(flags.length).toBeGreaterThanOrEqual(1);
      expect(flags.map((f) => f.code)).toContain(code);
      expect(requiresInPersonCare(request(text))).toBe(true);
    });
  }

  it('returns no flag for a mild cough', () => {
    expect(detectRedFlags('légère toux depuis hier')).toEqual([]);
    expect(requiresInPersonCare(request('légère toux depuis hier'))).toBe(false);
  });

  it('a high prolonged fever alone requires in-person care', () => {
    expect(requiresInPersonCare(request('fièvre', { temperatureC: 39.5, durationDays: 3 }))).toBe(true);
  });
});
