/**
 * Who is signed in, and how far through onboarding they got.
 *
 * Onboarding is three steps — phone, profile, insurance — and a patient in
 * Conakry will drop out of the middle of it when the network dies or their
 * battery goes. So the stage lives on the session rather than in component
 * state: reopening the app puts them back on the step they left, not at the
 * start. Making someone re-enter their policy number because they lost signal
 * is how you lose them.
 */

import type { Gnf } from './money';

export type PatientProfile = {
  fullName: string;
  dateOfBirth: Date;
  /** Free-text landmarks; see the note on DeliveryAddress. */
  addressDescription: string;
  /** A relative or neighbour, for when the patient's own line is unreachable. */
  secondaryPhone?: string;
};

export type InsuranceLink = {
  insurerName: string;
  /**
   * The name printed on the card, which is not always the patient's own: a
   * child or a spouse is covered under the policyholder's name, and a claim
   * filed against the wrong one comes back rejected.
   */
  holderName: string;
  policyNumber: string;
  memberNumber: string;
  coverageRateBps: number;
  remainingCeiling?: Gnf;
};

/**
 * The steps, in order. `complete` is the only stage that may reach the app.
 */
export const OnboardingStage = {
  /** Explicit consent to health-data processing. Cannot be skipped. */
  CONSENT: 'consent',
  /** Name, date of birth, delivery address. */
  PROFILE: 'profile',
  /** Skippable. */
  INSURANCE: 'insurance',
  COMPLETE: 'complete',
} as const;

export type OnboardingStage = (typeof OnboardingStage)[keyof typeof OnboardingStage];

export type Session = {
  /** Bearer token for the API. Never logged, never in a URL. */
  token: string;
  userId: string;
  phone: string;
  stage: OnboardingStage;
  /** When the patient ticked the health-data consent. Absent on legacy sessions. */
  consentedAt?: Date;
  profile?: PatientProfile;
  insurance?: InsuranceLink;
};

export function isOnboarded(session: Session | null): session is Session {
  return session?.stage === OnboardingStage.COMPLETE;
}

/** The next onboarding stage; the order of signup is stated here, once. */
export function nextStage(current: OnboardingStage): OnboardingStage {
  if (current === OnboardingStage.CONSENT) return OnboardingStage.PROFILE;
  if (current === OnboardingStage.PROFILE) return OnboardingStage.INSURANCE;
  return OnboardingStage.COMPLETE;
}

/**
 * True when the patient has not yet recorded consent. A session stored by a
 * build that predates the consent step sits at profile/insurance/complete with
 * no `consentedAt`; it must be sent back through consent before anything else.
 */
export function requiresConsent(session: Session): boolean {
  return session.consentedAt === undefined;
}

/**
 * Guinean mobile numbers are 9 digits, conventionally written in pairs and
 * commonly pasted with spaces, dashes or a +224 country code. Normalising
 * before validating means a patient is never rejected for formatting.
 */
export function normalisePhone(input: string): string {
  const digits = input.replace(/\D/g, '');
  const withoutCountryCode = digits.startsWith('224') ? digits.slice(3) : digits;
  return withoutCountryCode.slice(0, 9);
}

export function isValidGuineanMobile(input: string): boolean {
  const normalised = normalisePhone(input);
  // Mobile prefixes in Guinea are 6xx; landlines are not reachable by SMS and
  // would strand the user at the OTP step with no way forward.
  return /^6\d{8}$/.test(normalised);
}

/** Formats for display as `6XX XX XX XX`. */
export function formatPhone(input: string): string {
  const n = normalisePhone(input);
  const groups = [n.slice(0, 3), n.slice(3, 5), n.slice(5, 7), n.slice(7, 9)].filter(Boolean);
  return groups.join(' ');
}
