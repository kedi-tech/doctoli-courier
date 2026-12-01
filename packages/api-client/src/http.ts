/**
 * The one HTTP transport every app uses against the DÔCTÔLI backend.
 *
 * It owns the four rules of docs/FRONTEND-API.md that every call shares:
 * bearer auth, the `{ code, message }` error body, the Idempotency-Key header,
 * and the refresh-token rotation (one refresh in flight at a time, the new
 * refresh token always replacing the old one).
 */

import { ApiError, NETWORK_ERROR_CODE, NETWORK_ERROR_MESSAGE } from './errors';
import type { TokenPair, TokenStore } from './tokens';

export type AppName = 'patient' | 'pharmacy' | 'courier' | 'clinic' | 'insurer' | 'ops' | 'governance';

export type Query = Record<string, string | number | boolean | undefined | null | string[]>;

export type RequestOptions = {
  query?: Query;
  body?: unknown;
  /** Required by the server on the operations listed in FRONTEND-API §2.2. */
  idempotencyKey?: string;
  /** Public endpoints (OTP, /insurers, /health) send no bearer token. */
  auth?: boolean;
  /** Return the raw Response (binary endpoints such as prescription images). */
  raw?: boolean;
  signal?: AbortSignal;
};

export type HttpClientOptions = {
  /** e.g. `https://doctoli.kedi-tech.com` — no trailing `/v1`. */
  baseUrl: string;
  tokens: TokenStore;
  /** Called once the session cannot be recovered (refresh failed or revoked). */
  onSessionLost?: () => void;
  fetchImpl?: typeof fetch;
};

export type HttpClient = {
  readonly baseUrl: string;
  readonly tokens: TokenStore;
  request<T>(method: string, path: string, options?: RequestOptions): Promise<T>;
  get<T>(path: string, options?: Omit<RequestOptions, 'body'>): Promise<T>;
  post<T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'body'>): Promise<T>;
  put<T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'body'>): Promise<T>;
  patch<T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'body'>): Promise<T>;
  /** Exchanges the stored refresh token for a new pair. Null when there is none or it is refused. */
  refresh(): Promise<TokenPair | null>;
  /** Absolute URL for a path, for `<Image source={{ uri, headers }}>`. */
  url(path: string, query?: Query): string;
  /** `{ Authorization }` for binary endpoints loaded outside `request`. */
  authHeaders(): Promise<Record<string, string>>;
};

const API_PREFIX = '/v1';

function buildUrl(baseUrl: string, path: string, query?: Query): string {
  const base = baseUrl.replace(/\/+$/, '');
  const full = path.startsWith('/v1/') || path.startsWith('/health') || path.startsWith('/ready')
    ? path
    : `${API_PREFIX}${path.startsWith('/') ? path : `/${path}`}`;
  const params: string[] = [];
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === '') continue;
    const encoded = Array.isArray(value) ? value.join(',') : String(value);
    params.push(`${encodeURIComponent(key)}=${encodeURIComponent(encoded)}`);
  }
  return `${base}${full}${params.length ? `?${params.join('&')}` : ''}`;
}

async function toApiError(response: Response): Promise<ApiError> {
  const requestId = response.headers.get('X-Request-Id') ?? undefined;
  const retryAfter = response.headers.get('Retry-After');
  let body: { code?: string; message?: string; details?: unknown } = {};
  try {
    body = await response.json();
  } catch {
    // Not JSON (proxy error page): fall back to the status.
  }
  return new ApiError({
    status: response.status,
    code: body.code ?? (response.status >= 500 ? 'internal_error' : `http_${response.status}`),
    message: body.message ?? 'Une erreur est survenue. Réessayez plus tard.',
    details: body.details,
    requestId,
    retryAfterSec: retryAfter ? Number(retryAfter) || undefined : undefined,
  });
}

export function createHttpClient(options: HttpClientOptions): HttpClient {
  const { baseUrl, tokens, onSessionLost } = options;
  const doFetch = options.fetchImpl ?? ((input, init) => fetch(input, init));
  let refreshing: Promise<TokenPair | null> | null = null;

  async function refresh(): Promise<TokenPair | null> {
    // Single flight: two screens hitting 401 together must not both rotate,
    // or the second rotation replays a dead token and the server revokes the
    // whole session.
    refreshing ??= (async () => {
      const current = await tokens.load();
      if (!current?.refreshToken) return null;
      let response: Response;
      try {
        response = await doFetch(buildUrl(baseUrl, '/auth/refresh'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ refreshToken: current.refreshToken }),
        });
      } catch {
        // Offline: keep the tokens, the next call will try again.
        return null;
      }
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) await tokens.clear();
        return null;
      }
      const body = (await response.json()) as { accessToken: string; refreshToken: string };
      const next = { accessToken: body.accessToken, refreshToken: body.refreshToken };
      await tokens.save(next);
      return next;
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  async function send(method: string, path: string, opts: RequestOptions, token?: string): Promise<Response> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
    if (token) headers.Authorization = `Bearer ${token}`;
    try {
      return await doFetch(buildUrl(baseUrl, path, opts.query), {
        method,
        headers,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
        signal: opts.signal,
      });
    } catch (error) {
      if ((error as { name?: string })?.name === 'AbortError') throw error;
      throw new ApiError({ status: 0, code: NETWORK_ERROR_CODE, message: NETWORK_ERROR_MESSAGE });
    }
  }

  async function request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
    const useAuth = opts.auth !== false;
    let token = useAuth ? (await tokens.load())?.accessToken : undefined;
    let response = await send(method, path, opts, token);

    if (useAuth && response.status === 401) {
      const err = await toApiError(response);
      // A wrong OTP is a 401 too, but it never carries a bearer token.
      if (err.code === 'session_expired' || err.code === 'unauthenticated') {
        const next = await refresh();
        if (!next) {
          onSessionLost?.();
          throw err;
        }
        token = next.accessToken;
        response = await send(method, path, opts, token);
        if (response.status === 401) {
          const second = await toApiError(response);
          await tokens.clear();
          onSessionLost?.();
          throw second;
        }
      } else {
        throw err;
      }
    }

    if (!response.ok) throw await toApiError(response);
    if (opts.raw) return response as unknown as T;
    if (response.status === 204) return undefined as T;
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  return {
    baseUrl,
    tokens,
    request,
    get: (path, o) => request('GET', path, o),
    post: (path, body, o) => request('POST', path, { ...o, body }),
    put: (path, body, o) => request('PUT', path, { ...o, body }),
    patch: (path, body, o) => request('PATCH', path, { ...o, body }),
    refresh,
    url: (path, query) => buildUrl(baseUrl, path, query),
    async authHeaders(): Promise<Record<string, string>> {
      const token = (await tokens.load())?.accessToken;
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      return headers;
    },
  };
}
