import { describe, expect, it } from 'vitest';
import {
  nextStage,
  OnboardingStage,
  requiresConsent,
  type Session,
} from '../src/session';

const base: Session = {
  token: 't',
  userId: 'u',
  phone: '620000000',
  stage: OnboardingStage.PROFILE,
};

describe('nextStage', () => {
  it('walks signup in order: consent, profile, insurance, complete', () => {
    const visited: OnboardingStage[] = [OnboardingStage.CONSENT];
    while (visited[visited.length - 1] !== OnboardingStage.COMPLETE) {
      visited.push(nextStage(visited[visited.length - 1]!));
    }
    expect(visited).toEqual(['consent', 'profile', 'insurance', 'complete']);
  });

  it('never lets consent be skipped: it always leads to profile', () => {
    expect(nextStage(OnboardingStage.CONSENT)).toBe(OnboardingStage.PROFILE);
  });

  it('stays complete once complete', () => {
    expect(nextStage(OnboardingStage.COMPLETE)).toBe(OnboardingStage.COMPLETE);
  });
});

describe('requiresConsent', () => {
  it('is true for a legacy session past consent with no consentedAt', () => {
    for (const stage of [
      OnboardingStage.PROFILE,
      OnboardingStage.INSURANCE,
      OnboardingStage.COMPLETE,
    ]) {
      expect(requiresConsent({ ...base, stage })).toBe(true);
    }
  });

  it('is true at the consent stage itself', () => {
    expect(requiresConsent({ ...base, stage: OnboardingStage.CONSENT })).toBe(true);
  });

  it('is false once consent has been recorded', () => {
    const consentedAt = new Date('2026-11-23T10:00:00Z');
    expect(requiresConsent({ ...base, consentedAt })).toBe(false);
    expect(
      requiresConsent({ ...base, stage: OnboardingStage.COMPLETE, consentedAt }),
    ).toBe(false);
  });
});
