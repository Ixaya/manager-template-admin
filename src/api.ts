import type { RestError } from '@ixaya/manager-ui-vue';

import type { RegistryPayload } from './types.ts';
import { parseRegistry } from './registry.ts';

/**
 * The client of the Manager API, and the only place a URL is written.
 *
 * Two rules the rest of the template relies on:
 *
 *  - a failed request throws `ApiError` carrying the framework's envelope, so a
 *    screen renders the sentence the server wrote instead of a guess, and never
 *    an `alert`;
 *  - the `httpStatus` is kept as a number, because the behaviour differs by
 *    class: 401 sends the person to the sign-in screen, 403 is a screen the
 *    server refused, and neither of them is "something went wrong".
 *
 * The API key lives in this closure and nowhere else: it is not put on `window`,
 * not written to `localStorage` or `sessionStorage`, and not handed to a module
 * bundle. A module asks for data through `host.fetch`, which is a bound function
 * — there is no object to read a token out of.
 */

export class ApiError extends Error {
  readonly httpStatus: number;
  readonly envelope: RestError;

  constructor(httpStatus: number, envelope: RestError) {
    super(envelope.message);
    this.name = 'ApiError';
    this.httpStatus = httpStatus;
    this.envelope = envelope;
  }

  /** The session is gone or was never there. */
  get isUnauthenticated(): boolean {
    return this.httpStatus === 401;
  }

  /** The server answered, and refused this caller: the sentence is the server's. */
  get isForbidden(): boolean {
    return this.httpStatus === 403;
  }

  /** No answer at all: the network, not the server. */
  get isNetwork(): boolean {
    return this.httpStatus === 0;
  }
}

export interface Credentials {
  username: string;
  password: string;
  deviceUuid?: string;
}

export interface SignInPayload {
  profile: { id: number; email: string; username?: string; first_name?: string | null; last_name?: string | null };
  apiKey: string;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
}

/**
 * What the shell needs from the API. The demo build implements this same
 * interface over recorded answers, which is why the screens cannot tell the
 * difference: the code under test is the real one either way.
 */
export interface Transport {
  signIn(credentials: Credentials): Promise<SignInPayload>;
  profile(): Promise<SignInPayload['profile']>;
  registry(): Promise<RegistryPayload>;
  request<T>(path: string, options?: RequestOptions): Promise<T>;
  signOut(): Promise<void>;
  /** Whether this tab holds a key. Used by the shell, never by a module. */
  hasKey(): boolean;
}

type Fetch = typeof fetch;

const JSON_HEADERS = { Accept: 'application/json' };

function parseBody(text: string): unknown {
  if (text === '') return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** The per-request failure object, from the wire, with nothing invented. */
function envelopeOf(status: number, body: unknown): RestError {
  const record = (body ?? {}) as Partial<RestError>;
  return {
    status: 0,
    message:
      typeof record.message === 'string' && record.message !== ''
        ? record.message
        : `The server answered ${status}.`,
    httpStatus: status,
    ...(record.error ? { error: record.error } : {}),
  };
}

export function createHttpTransport(
  options: { base?: string; revoke?: { method: 'POST' | 'DELETE'; path: string } | null; fetchImpl?: Fetch } = {},
): Transport {
  const base = options.base ?? '';
  const revoke = options.revoke ?? null;
  const doFetch: Fetch = options.fetchImpl ?? ((input, init) => fetch(input, init));

  /* The key of this tab. A `let` in a closure: nothing outside can read it. */
  let apiKey: string | null = null;

  async function call<T>(path: string, init: RequestInit): Promise<T> {
    const headers: Record<string, string> = { ...JSON_HEADERS, ...((init.headers as Record<string, string>) ?? {}) };
    if (apiKey !== null) headers['X-API-KEY'] = apiKey;

    let response: Response;
    try {
      response = await doFetch(`${base}${path}`, { credentials: 'same-origin', ...init, headers });
    } catch {
      throw new ApiError(0, {
        status: 0,
        message: 'The API could not be reached from this browser. Check the connection and try again.',
        httpStatus: 0,
      });
    }

    const body = parseBody(await response.text());

    if (!response.ok) throw new ApiError(response.status, envelopeOf(response.status, body));

    return body as T;
  }

  return {
    async signIn(credentials: Credentials): Promise<SignInPayload> {
      const form = new URLSearchParams();
      form.set('username', credentials.username);
      form.set('password', credentials.password);
      if (credentials.deviceUuid !== undefined) form.set('device_uuid', credentials.deviceUuid);

      const body = await call<{
        status?: number;
        message?: string;
        response?: { profile?: SignInPayload['profile']; api_key?: string };
      }>('/auth/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });

      const profile = body.response?.profile;
      const key = body.response?.api_key;
      if (body.status !== 1 || !profile || typeof key !== 'string' || key === '') {
        throw new ApiError(401, {
          status: 0,
          message: body.message ?? 'The server accepted the request but issued no session.',
          httpStatus: 401,
        });
      }

      apiKey = key;
      return { profile, apiKey: key };
    },

    async profile(): Promise<SignInPayload['profile']> {
      const body = await call<{ response?: { profile?: SignInPayload['profile'] } }>('/auth/api/profile', {
        method: 'GET',
      });
      const profile = body.response?.profile;
      if (!profile) {
        throw new ApiError(500, {
          status: 0,
          message: 'The profile endpoint answered without a profile.',
          httpStatus: 500,
        });
      }
      return profile;
    },

    async registry(): Promise<RegistryPayload> {
      const body = await call<unknown>('/modules/api/registry', { method: 'GET' });
      return parseRegistry(body);
    },

    async request<T>(path: string, requestOptions: RequestOptions = {}): Promise<T> {
      const init: RequestInit = { method: requestOptions.method ?? 'GET' };
      if (requestOptions.body !== undefined) {
        init.body = JSON.stringify(requestOptions.body);
        init.headers = { 'Content-Type': 'application/json' };
      }
      const body = await call<{ response?: T; status?: number; message?: string }>(path, init);
      /* A REST answer carries the payload under `response`; a 2xx without it is
         the endpoint's own shape and is returned as it arrived. */
      return (body !== null && typeof body === 'object' && 'response' in body ? body.response : body) as T;
    },

    async signOut(): Promise<void> {
      if (revoke !== null) {
        try {
          await call<unknown>(revoke.path, { method: revoke.method });
        } catch {
          /* A session that already expired is already signed out; signing out
             must never fail in the person's face. */
        }
      }
      apiKey = null;
    },

    hasKey(): boolean {
      return apiKey !== null;
    },
  };
}
