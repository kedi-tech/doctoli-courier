/**
 * The courier app's connection to the DÔCTÔLI backend. `EXPO_PUBLIC_API_URL`
 * set: the real server; unset: the mock (FRONTEND-API §1). Read with a literal
 * `process.env.EXPO_PUBLIC_…`, the only form Expo inlines.
 */

import * as SecureStore from 'expo-secure-store';

import { createAuthClient, createHttpClient, IntentKeys, keyValueTokenStore } from '@doctoli/api-client';

export const API_URL: string | undefined = process.env.EXPO_PUBLIC_API_URL?.trim() || undefined;

export const USE_BACKEND = API_URL !== undefined;

const sessionLostListeners = new Set<() => void>();

export function onSessionLost(cb: () => void): () => void {
  sessionLostListeners.add(cb);
  return () => void sessionLostListeners.delete(cb);
}

export const http = createHttpClient({
  baseUrl: API_URL ?? 'http://localhost:3000',
  tokens: keyValueTokenStore(SecureStore, 'doctoli.courier.tokens'),
  onSessionLost: () => sessionLostListeners.forEach((l) => l()),
});

export const authClient = createAuthClient(http, 'courier');

export const intents = new IntentKeys();
