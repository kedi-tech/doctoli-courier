import { describe, expect, it, vi } from 'vitest';

import { ApiError, createAuthClient, createHttpClient, memoryTokenStore, reviveDates } from '../src';

type Call = { url: string; init: RequestInit };

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function fakeFetch(responder: (call: Call, index: number) => Response) {
  const calls: Call[] = [];
  const impl = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(url), init: init ?? {} };
    calls.push(call);
    return responder(call, calls.length - 1);
  });
  return { calls, impl: impl as unknown as typeof fetch };
}

describe('createHttpClient', () => {
  it('prefixes /v1, encodes the query and sends the bearer token', async () => {
    const tokens = memoryTokenStore();
    await tokens.save({ accessToken: 'A1', refreshToken: 'R1' });
    const { calls, impl } = fakeFetch(() => json(200, []));
    const http = createHttpClient({ baseUrl: 'https://api.test/', tokens, fetchImpl: impl });

    await http.get('/patient/orders', { query: { status: 'LIVRE', empty: undefined, items: ['a', 'b'] } });

    expect(calls[0]!.url).toBe('https://api.test/v1/patient/orders?status=LIVRE&items=a%2Cb');
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe('Bearer A1');
  });

  it('turns the { code, message } body into an ApiError with the request id', async () => {
    const { impl } = fakeFetch(() =>
      json(403, { code: 'consent_required', message: 'Votre consentement est requis.' }, { 'X-Request-Id': 'req-9' }),
    );
    const http = createHttpClient({ baseUrl: 'https://api.test', tokens: memoryTokenStore(), fetchImpl: impl });

    const error = await http.get('/patient/member').catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 403, code: 'consent_required', requestId: 'req-9' });
    expect(error.message).toBe('Votre consentement est requis.');
  });

  it('sends the Idempotency-Key header when given', async () => {
    const { calls, impl } = fakeFetch(() => json(200, {}));
    const http = createHttpClient({ baseUrl: 'https://api.test', tokens: memoryTokenStore(), fetchImpl: impl });
    await http.post('/patient/orders', { a: 1 }, { idempotencyKey: 'key-123456' });
    expect((calls[0]!.init.headers as Record<string, string>)['Idempotency-Key']).toBe('key-123456');
  });

  it('refreshes once on session_expired, stores the rotated pair and retries', async () => {
    const tokens = memoryTokenStore();
    await tokens.save({ accessToken: 'old', refreshToken: 'R1' });
    const { calls, impl } = fakeFetch((call) => {
      if (call.url.endsWith('/auth/refresh')) return json(200, { accessToken: 'new', refreshToken: 'R2' });
      const auth = (call.init.headers as Record<string, string>).Authorization;
      return auth === 'Bearer new' ? json(200, { ok: true }) : json(401, { code: 'session_expired', message: 'x' });
    });
    const http = createHttpClient({ baseUrl: 'https://api.test', tokens, fetchImpl: impl });

    const [a, b] = await Promise.all([http.get('/a'), http.get('/b')]);

    expect(a).toEqual({ ok: true });
    expect(b).toEqual({ ok: true });
    expect(calls.filter((c) => c.url.endsWith('/auth/refresh'))).toHaveLength(1);
    expect(await tokens.load()).toEqual({ accessToken: 'new', refreshToken: 'R2' });
  });

  it('clears the tokens and reports the lost session when the refresh is refused', async () => {
    const tokens = memoryTokenStore();
    await tokens.save({ accessToken: 'old', refreshToken: 'R1' });
    const onSessionLost = vi.fn();
    const { impl } = fakeFetch((call) =>
      call.url.endsWith('/auth/refresh')
        ? json(401, { code: 'unauthenticated', message: 'x' })
        : json(401, { code: 'session_expired', message: 'Session expirée.' }),
    );
    const http = createHttpClient({ baseUrl: 'https://api.test', tokens, fetchImpl: impl, onSessionLost });

    await expect(http.get('/a')).rejects.toMatchObject({ code: 'session_expired' });
    expect(onSessionLost).toHaveBeenCalledOnce();
    expect(await tokens.load()).toBeNull();
  });

  it('reports a network failure as network_error', async () => {
    const impl = (async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    const http = createHttpClient({ baseUrl: 'https://api.test', tokens: memoryTokenStore(), fetchImpl: impl });
    await expect(http.get('/a')).rejects.toMatchObject({ code: 'network_error', status: 0 });
  });
});

describe('createAuthClient', () => {
  it('verifies the code without a token and stores the returned pair', async () => {
    const tokens = memoryTokenStore();
    const { calls, impl } = fakeFetch(() =>
      json(200, { tokenType: 'Bearer', accessToken: 'A', refreshToken: 'R', expiresIn: 900, session: { app: 'patient' } }),
    );
    const auth = createAuthClient(createHttpClient({ baseUrl: 'https://api.test', tokens, fetchImpl: impl }), 'patient');

    await auth.verifyOtp('620000001', '000000');

    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ phone: '620000001', app: 'patient', code: '000000' });
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBeUndefined();
    expect(await tokens.load()).toEqual({ accessToken: 'A', refreshToken: 'R' });
  });

  it('a wrong code is an error, not a refresh', async () => {
    const { calls, impl } = fakeFetch(() => json(401, { code: 'wrong_otp', message: 'Code incorrect.' }));
    const auth = createAuthClient(
      createHttpClient({ baseUrl: 'https://api.test', tokens: memoryTokenStore(), fetchImpl: impl }),
      'patient',
    );
    await expect(auth.verifyOtp('620000001', '111111')).rejects.toMatchObject({ code: 'wrong_otp' });
    expect(calls).toHaveLength(1);
  });
});

describe('reviveDates', () => {
  it('revives ISO instants and leaves calendar days alone', () => {
    const out = reviveDates({ at: '2026-11-26T10:42:33.491Z', day: '2027-06-30', n: [{ t: '2026-11-26T10:00:00Z' }] });
    expect(out.at).toBeInstanceOf(Date);
    expect(out.day).toBe('2027-06-30');
    expect(out.n[0]!.t).toBeInstanceOf(Date);
  });
});
