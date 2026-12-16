import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';

import type { RequestOptions, Transport } from '../src/api.ts';
import {
  BundleError,
  assertModuleScope,
  createModuleHost,
  digestMatches,
  mountModuleBundle,
  parseIntegrity,
} from '../src/host.ts';
import type { RegistryModule } from '../src/types.ts';

/**
 * The host: the integrity it insists on, and the API a bundle can and cannot see.
 *
 * These are the two claims the card makes about running somebody else's code, so
 * they are the two things tested here: the bytes that run are the bytes that were
 * hashed, and the object the bundle receives has no way to reach the session key.
 */

const BUNDLE = 'export const contract = 1; export function mount() {}\n';

function integrityOf(text: string, algorithm: 'sha256' | 'sha384' | 'sha512' = 'sha384'): string {
  return `${algorithm}-${createHash(algorithm).update(Buffer.from(text, 'utf8')).digest('base64')}`;
}

const moduleEntry = (integrity: string): RegistryModule => ({
  name: 'wiki',
  version: '0.1.0',
  contract: 1,
  frontend: {
    package: '@ixaya/manager-module-wiki',
    version: '0.1.0',
    entry: 'https://cdn.example.test/wiki/bundle.js',
    integrity,
    surfaces: ['admin'],
    routes: [{ path: '/wiki', label: 'Wiki', permission: 'wiki.read' }],
    slots: ['admin.nav.primary'],
  },
});

/** A transport that records what the host asked it for. */
function fakeTransport(): Transport & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    signIn: async () => ({ profile: { id: 1, email: 'a@example.test' }, apiKey: 'secret-key' }),
    profile: async () => ({ id: 1, email: 'a@example.test' }),
    registry: async () => ({ schema: 1, modules: [] }),
    request: async <T>(path: string, _options?: RequestOptions) => {
      calls.push(path);
      return { ok: true } as T;
    },
    signOut: async () => {},
    hasKey: () => true,
  };
}

/* --------------------------------------------------------------- the integrity */

test('the declared integrity is read in the three algorithms the contract accepts', () => {
  assert.equal(parseIntegrity('sha256-AAAA').algorithm, 'SHA-256');
  assert.equal(parseIntegrity('sha384-AAAA').algorithm, 'SHA-384');
  assert.equal(parseIntegrity('sha512-AAAA').algorithm, 'SHA-512');
  assert.equal(parseIntegrity('  sha384-AAAA  ').value, 'AAAA');
});

test('an integrity the host cannot check is refused, with its form named', () => {
  for (const bad of ['', 'md5-AAAA', 'sha384', 'sha384-', 'sha384-AA AA', 'AAAA', 'sha384-AA==BB']) {
    assert.throws(
      () => parseIntegrity(bad),
      (error: unknown) => error instanceof BundleError && error.reason === 'malformed-integrity',
      `${JSON.stringify(bad)} must be refused`,
    );
  }
});

test('the digest of the served bytes is compared, and a different byte is a different digest', async () => {
  const declared = parseIntegrity(integrityOf(BUNDLE));
  assert.equal(await digestMatches(new TextEncoder().encode(BUNDLE).buffer as ArrayBuffer, declared), true);

  const tampered = new TextEncoder().encode(`${BUNDLE}// one byte more`).buffer as ArrayBuffer;
  assert.equal(await digestMatches(tampered, declared), false);
});

/* ------------------------------------------------------------------ the API */

test('the host a bundle receives is frozen and carries exactly what the contract says', () => {
  const host = createModuleHost({
    module: 'wiki',
    route: '/wiki',
    transport: fakeTransport(),
    notify: () => {},
    navigate: () => {},
    state: () => {},
  });

  assert.equal(Object.isFrozen(host), true);
  assert.deepEqual(Object.keys(host).sort(), ['fetch', 'module', 'navigate', 'notify', 'route', 'state']);
});

test('there is no token on the host, in any spelling', () => {
  const host = createModuleHost({
    module: 'wiki',
    route: '/wiki',
    transport: fakeTransport(),
    notify: () => {},
    navigate: () => {},
    state: () => {},
  });

  for (const name of ['token', 'apiKey', 'key', 'session', 'transport', 'headers']) {
    assert.equal(name in host, false, `${name} must not be reachable from the host`);
  }
  /* Frozen, and strict mode inside a module: hanging a property on it throws. */
  assert.throws(() => {
    (host as unknown as Record<string, unknown>).token = 'stolen';
  }, TypeError);
});

test('a module calls its own API and no other', async () => {
  const transport = fakeTransport();
  const host = createModuleHost({
    module: 'wiki',
    route: '/wiki',
    transport,
    notify: () => {},
    navigate: () => {},
    state: () => {},
  });

  await host.fetch('/wiki/api/pages');
  assert.deepEqual(transport.calls, ['/wiki/api/pages']);

  for (const foreign of ['/invoices/api/invoices', '/auth/api/profile', '/modules/api/registry', 'https://evil.example.test/x', '//evil.example.test/x', '/wiki/../../auth/api/profile']) {
    await assert.rejects(host.fetch(foreign), /host\.fetch/, `${foreign} must be refused before any request`);
  }
  assert.deepEqual(transport.calls, ['/wiki/api/pages'], 'no foreign request reached the transport');
});

test('the scope rule is a pure function, so a host cannot drift from it', () => {
  assert.equal(assertModuleScope('wiki', '/wiki/api/pages'), '/wiki/api/pages');
  assert.throws(() => assertModuleScope('wiki', '/wikis/api/pages'));
  assert.throws(() => assertModuleScope('wiki', 'wiki/api/pages'));
});

/* ------------------------------------------------------------- mounting bytes */

function responseWith(text: string, status = 200): Response {
  return new Response(text, { status, headers: { 'Content-Type': 'text/javascript' } });
}

test('the bytes that run are the bytes that were hashed', async () => {
  const seen: string[] = [];
  const mounted = await mountModuleBundle({
    module: moduleEntry(integrityOf(BUNDLE)),
    element: {} as HTMLElement,
    host: createModuleHost({
      module: 'wiki',
      route: '/wiki',
      transport: fakeTransport(),
      notify: () => {},
      navigate: () => {},
      state: () => {},
    }),
    fetchImpl: async () => responseWith(BUNDLE),
    objectUrl: (blob) => {
      seen.push(`blob:${blob.type}`);
      return 'blob:verified';
    },
    revokeUrl: (url) => seen.push(`revoked:${url}`),
    importer: async (url) => {
      seen.push(`imported:${url}`);
      return { contract: 1, mount: () => () => seen.push('unmounted') };
    },
  });

  mounted.unmount();
  assert.deepEqual(seen, ['blob:text/javascript', 'imported:blob:verified', 'unmounted', 'revoked:blob:verified']);
});

test('a bundle whose digest does not match is never imported', async () => {
  const imported: string[] = [];
  await assert.rejects(
    mountModuleBundle({
      module: moduleEntry(integrityOf('something else')),
      element: {} as HTMLElement,
      host: createModuleHost({
        module: 'wiki',
        route: '/wiki',
        transport: fakeTransport(),
        notify: () => {},
        navigate: () => {},
        state: () => {},
      }),
      fetchImpl: async () => responseWith(BUNDLE),
      objectUrl: () => 'blob:never',
      revokeUrl: () => {},
      importer: async (url) => {
        imported.push(url);
        return { contract: 1, mount: () => {} };
      },
    }),
    (error: unknown) =>
      error instanceof BundleError &&
      error.reason === 'integrity-mismatch' &&
      error.message.includes('Nothing was executed'),
  );

  assert.deepEqual(imported, [], 'nothing was imported, so nothing ran');
});

test('a malformed integrity, a bad HTTP answer and a broken namespace each say so', async () => {
  const host = createModuleHost({
    module: 'wiki',
    route: '/wiki',
    transport: fakeTransport(),
    notify: () => {},
    navigate: () => {},
    state: () => {},
  });

  const attempt = (overrides: Partial<Parameters<typeof mountModuleBundle>[0]>) =>
    mountModuleBundle({
      module: moduleEntry('sha384-AAAA'),
      element: {} as HTMLElement,
      host,
      fetchImpl: async () => responseWith(BUNDLE),
      objectUrl: () => 'blob:x',
      revokeUrl: () => {},
      importer: async () => ({ contract: 1, mount: () => {} }),
      ...overrides,
    });

  await assert.rejects(attempt({ module: moduleEntry('nonsense') }), /cannot verify/);
  await assert.rejects(attempt({ fetchImpl: async () => responseWith('nope', 404) }), /HTTP 404/);
  await assert.rejects(attempt({ fetchImpl: async () => Promise.reject(new Error('offline')) }), /could not be downloaded/);
  await assert.rejects(
    attempt({ module: moduleEntry(integrityOf(BUNDLE)), importer: async () => ({ contract: 2 }) }),
    /module contract/,
  );
  await assert.rejects(
    attempt({
      module: moduleEntry(integrityOf(BUNDLE)),
      importer: async () => ({
        contract: 1,
        mount: () => {
          throw new Error('the bundle broke while mounting');
        },
      }),
    }),
    /failed while mounting/,
  );
});
