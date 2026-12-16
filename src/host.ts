import type { RequestOptions, Transport } from './api.ts';
import type { HostState, RegistryModule } from './types.ts';

/**
 * The module host: the only code in this template that downloads and runs bytes
 * it did not compile.
 *
 * Four rules, and each one is a test:
 *
 *  1. **The declared bytes, or nothing.** The bundle is fetched, its digest is
 *     compared against the `integrity` the registry declares, and the code that
 *     runs is the blob of the bytes that were hashed. Verifying and *then*
 *     re-fetching the URL would leave a window in which what runs is not what
 *     was checked.
 *  2. **A closed API.** The bundle receives `fetch`, `notify`, `navigate`,
 *     `state`, and its own name and route. It is frozen: a module cannot add a
 *     property to it, and cannot reach the transport behind it.
 *  3. **No session token, ever.** The key lives in the transport's closure. The
 *     host hands the module a bound function that adds it on the way out; there
 *     is no object, property or storage entry from which a bundle could read it.
 *  4. **Its own API and no other.** `host.fetch` only accepts a path under the
 *     module's own prefix, so a bundle cannot call the auth endpoints or another
 *     module's API with this person's session.
 *
 * CSP for the host that serves this template: `script-src` must allow the origin
 * of the module entries plus `blob:` (verified code runs from a blob URL), and
 * `connect-src` must allow the module origins so the bytes can be fetched and
 * hashed. `eval` and string execution are outside the contract, and this file
 * never uses them.
 */

export type RefusalReason =
  | 'malformed-integrity'
  | 'network'
  | 'integrity-mismatch'
  | 'not-a-module'
  | 'mount-failed';

/** A bundle the host refused. The message is written for the person reading the screen. */
export class BundleError extends Error {
  readonly reason: RefusalReason;

  constructor(reason: RefusalReason, message: string) {
    super(message);
    this.name = 'BundleError';
    this.reason = reason;
  }
}

export interface ParsedIntegrity {
  /** `SHA-256` / `SHA-384` / `SHA-512`, as `crypto.subtle.digest` names them. */
  algorithm: 'SHA-256' | 'SHA-384' | 'SHA-512';
  /** The token the registry declares, for messages that have to name it. */
  token: string;
  /** The base64 digest, exactly as declared. */
  value: string;
}

const ALGORITHMS: Record<string, ParsedIntegrity['algorithm']> = {
  sha256: 'SHA-256',
  sha384: 'SHA-384',
  sha512: 'SHA-512',
};

/**
 * `sha384-<base64>` — the only form the contract accepts.
 *
 * Refusing a malformed declaration instead of loading anyway is the point: an
 * integrity the host cannot check is an integrity the operator did not get.
 */
export function parseIntegrity(text: string): ParsedIntegrity {
  const trimmed = (text ?? '').trim();
  const match = /^(sha256|sha384|sha512)-([A-Za-z0-9+/]+={0,2})$/.exec(trimmed);
  if (match === null) {
    throw new BundleError(
      'malformed-integrity',
      'The registry declares an integrity this host cannot verify, so the bundle was not loaded. ' +
        'Expected the form sha384-<base64>.',
    );
  }
  return {
    algorithm: ALGORITHMS[match[1] as string] as ParsedIntegrity['algorithm'],
    token: match[1] as string,
    value: match[2] as string,
  };
}

function base64Of(bytes: ArrayBuffer): string {
  let binary = '';
  const view = new Uint8Array(bytes);
  for (const byte of view) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Whether these bytes are the bytes the registry declared. */
export async function digestMatches(
  bytes: ArrayBuffer,
  declared: ParsedIntegrity,
  subtle: SubtleCrypto = crypto.subtle,
): Promise<boolean> {
  const digest = await subtle.digest(declared.algorithm, bytes);
  return base64Of(digest) === declared.value;
}

/** The bundle contract: `export const contract = 1` plus a `mount`. */
export interface ModuleBundle {
  contract?: number;
  mount?: (context: { element: HTMLElement; host: ModuleHostApi }) => void | (() => void);
}

/** What a module may do once it is mounted. Frozen, and with no transport inside. */
export interface ModuleHostApi {
  readonly module: string;
  readonly route: string;
  fetch<T>(path: string, options?: RequestOptions): Promise<T>;
  notify(message: string, tone?: 'info' | 'success' | 'warning' | 'danger'): void;
  navigate(path: string): void;
  state(state: HostState): void;
}

const MODULE_CONTRACT = 1;

/** A module talks to its own API. Anything else is refused before a request is made. */
export function assertModuleScope(module: string, path: string): string {
  if (typeof path !== 'string' || !path.startsWith('/')) {
    throw new Error(`host.fetch: "${String(path)}" is not an absolute path`);
  }
  if (path.startsWith('//') || path.includes('://') || path.includes('..')) {
    throw new Error(`host.fetch: "${path}" leaves this origin`);
  }
  const prefix = `/${module}/`;
  if (!path.startsWith(prefix)) {
    throw new Error(`host.fetch: this module may only call ${prefix}…, not ${path}`);
  }
  return path;
}

export interface ModuleHostOptions {
  module: string;
  route: string;
  transport: Transport;
  notify: (message: string, tone?: 'info' | 'success' | 'warning' | 'danger') => void;
  navigate: (path: string) => void;
  state: (state: HostState) => void;
}

export function createModuleHost(options: ModuleHostOptions): ModuleHostApi {
  const host: ModuleHostApi = {
    module: options.module,
    route: options.route,
    fetch<T>(path: string, requestOptions?: RequestOptions): Promise<T> {
      try {
        assertModuleScope(options.module, path);
      } catch (error) {
        return Promise.reject(error as Error);
      }
      return options.transport.request<T>(path, requestOptions);
    },
    notify: (message, tone) => options.notify(message, tone),
    navigate: (path) => options.navigate(path),
    state: (state) => options.state(state),
  };

  /* Frozen: a bundle that tries to hang something off the host — a token it
     hopes to find, a second fetch it wants later — throws instead of succeeding
     quietly. */
  return Object.freeze(host);
}

export interface MountContext {
  module: RegistryModule;
  element: HTMLElement;
  host: ModuleHostApi;
  fetchImpl?: typeof fetch;
  subtle?: SubtleCrypto;
  /** `URL.createObjectURL` / `import`, injectable so the refusal paths are testable. */
  objectUrl?: (blob: Blob) => string;
  revokeUrl?: (url: string) => void;
  importer?: (url: string) => Promise<ModuleBundle>;
}

export interface MountedModule {
  /** Stops what the bundle mounted and drops the blob the code ran from. */
  unmount(): void;
}

/**
 * Downloads one module bundle, proves it is the declared one, and mounts it.
 *
 * Every failure answers a `BundleError` with a sentence a person can act on: the
 * screen above it renders that sentence, and nothing was executed.
 */
export async function mountModuleBundle(context: MountContext): Promise<MountedModule> {
  const { module, element, host } = context;
  const declared = parseIntegrity(module.frontend.integrity);

  const doFetch = context.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));

  let response: Response;
  try {
    /* No credentials: a bundle is public bytes, and a request that carried this
       person's session to a third-party origin would be a leak, not a feature. */
    response = await doFetch(module.frontend.entry, { credentials: 'omit', cache: 'no-store' });
  } catch {
    throw new BundleError(
      'network',
      `The ${module.name} bundle could not be downloaded from ${module.frontend.entry}. ` +
        'The host may not allow this origin: check the CSP of the deployment.',
    );
  }

  if (!response.ok) {
    throw new BundleError(
      'network',
      `The ${module.name} bundle answered HTTP ${response.status}. Nothing was mounted.`,
    );
  }

  const bytes = await response.arrayBuffer();
  const matches = await digestMatches(bytes, declared, context.subtle ?? crypto.subtle);
  if (!matches) {
    throw new BundleError(
      'integrity-mismatch',
      `The ${module.name} bundle is not the one the registry authorized: the ${declared.token} digest of the ` +
        'downloaded bytes does not match the declared integrity. Nothing was executed.',
    );
  }

  const createObjectUrl = context.objectUrl ?? ((blob: Blob) => URL.createObjectURL(blob));
  const revokeUrl = context.revokeUrl ?? ((url: string) => URL.revokeObjectURL(url));
  const importer =
    context.importer ??
    ((url: string) => import(/* @vite-ignore */ url) as unknown as Promise<ModuleBundle>);

  const url = createObjectUrl(new Blob([bytes], { type: 'text/javascript' }));

  let bundle: ModuleBundle;
  try {
    bundle = await importer(url);
  } catch {
    revokeUrl(url);
    throw new BundleError(
      'not-a-module',
      `The ${module.name} bundle was verified, but it does not parse as a module. Nothing was mounted.`,
    );
  }

  if (bundle.contract !== MODULE_CONTRACT || typeof bundle.mount !== 'function') {
    revokeUrl(url);
    throw new BundleError(
      'not-a-module',
      `The ${module.name} bundle does not implement the module contract (contract ${MODULE_CONTRACT} and a ` +
        '`mount`). Nothing was mounted.',
    );
  }

  let teardown: (() => void) | undefined;
  try {
    const result = bundle.mount({ element, host });
    teardown = typeof result === 'function' ? result : undefined;
  } catch {
    revokeUrl(url);
    throw new BundleError('mount-failed', `The ${module.name} bundle failed while mounting.`);
  }

  return {
    unmount() {
      try {
        if (typeof teardown === 'function') teardown();
      } finally {
        revokeUrl(url);
      }
    },
  };
}
