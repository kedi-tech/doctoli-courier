/**
 * Who is signed in at the counter.
 *
 * A pharmacy account is not a patient account with extra permissions — it is a
 * different account type on a different device, and this app can only ever
 * hold the pharmacy one.
 *
 * There is no sign-up here, on purpose. An officine is enrolled by DÔCTÔLI
 * against its Ordre des pharmaciens registration before its number can receive
 * a code — a counter that could register itself is a counter that could
 * dispense under a licence nobody checked. So the app only ever *signs in*:
 * the profile below arrives with the session, it is never typed in.
 */

export type PharmacyProfile = {
  name: string;
  /** Ordre des pharmaciens registration; what makes the account accountable. */
  licenceNumber: string;
  addressDescription: string;
  /** The person at the counter, for the prescription-view audit trail. */
  staffName: string;
};

export type CounterSession = {
  /** Bearer token for the API. Never logged, never in a URL. */
  token: string;
  userId: string;
  phone: string;
  pharmacyId: string;
  /** Enrolled server-side, so a signed-in counter always has one. */
  pharmacy: PharmacyProfile;
};

/**
 * Whether the counter is taking new orders. A pharmacy that is `fermee` keeps
 * its queue — closing is not the same as abandoning the orders already in it.
 */
export const CounterStatus = {
  OUVERTE: 'ouverte',
  /** Night duty rota; the only pharmacies a patient sees after hours. */
  EN_GARDE: 'en_garde',
  FERMEE: 'fermee',
} as const;

export type CounterStatus = (typeof CounterStatus)[keyof typeof CounterStatus];
