import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ApiError, type RequestOptions, type Transport } from '../src/api.ts';
import { createSession } from '../src/session.ts';

/**
 * The session machine: who is asking, and what the registry answered for them.
 *
 * The interesting cases are the two that a naive shell gets wrong: a session that
 * expired under an open page (401 → sign-in, not "something went wrong"), and a
 * registry that refuses the account (403 → authenticated, with a screen that says
 * who refused, not a boot failure).
 */

const MODULES = {
  schema: 1,
  modules: [
    {
      name: 'wiki',
      version: '0.1.0',
      contract: 1,
      frontend: {
        package: null,
        version: null,
        entry: 'https://cdn.example.test/wiki.js',
        integrity: 'sha384-AAAA',
        surfaces: ['admin'],
        routes: [{ path: '/wiki', label: 'Wiki', permission: 'wiki.read' }],
        slots: ['admin.nav.primary'],
      },
    },
  ],
};

function transport(overrides: Partial<Transport> = {}): Transport {
  return {
    signIn: async () => ({ profile: { id: 1, email: 'ada@example.test' }, apiKey: 'k' }),
    profile: async () => ({ id: 1, email: 'ada@example.test', first_name: 'Ada' }),
    registry: async () => MODULES,
    request: async <T>(_path: string, _options?: RequestOptions) => ({}) as T,
    signOut: async () => {},
    hasKey: () => true,
    ...overrides,
  };
}

const forbidden = (message: string) =>
  new ApiError(403, { status: 0, message, httpStatus: 403 });

test('a tab with no key goes straight to the sign-in screen, without asking the API anything', async () => {
  let asked = 0;
  const session = createSession(
    transport({
      hasKey: () => false,
      profile: async () => {
        asked += 1;
        return { id: 1, email: 'ada@example.test' };
      },
    }),
  );

  await session.boot();
  assert.equal(session.status.value, 'anonymous');
  assert.equal(asked, 0);
  assert.equal(session.registry.value, null);
});

test('a signed-in tab gets its identity and then the registry, in that order', async () => {
  const session = createSession(transport());
  await session.boot();

  assert.equal(session.status.value, 'authenticated');
  assert.equal(session.identity.value?.email, 'ada@example.test');
  assert.deepEqual(
    session.registry.value?.routes.map((route) => route.path),
    ['/wiki'],
  );
  assert.equal(session.registryFailure.value, null);
});

test('a session that expired under an open page returns to the sign-in screen', async () => {
  const session = createSession(
    transport({
      profile: async () => {
        throw new ApiError(401, { status: 0, message: 'A session is required.', httpStatus: 401 });
      },
    }),
  );

  await session.boot();
  assert.equal(session.status.value, 'anonymous');
  assert.equal(session.identity.value, null);
});

test('a registry that refuses the account is not a boot failure: the account is signed in', async () => {
  const session = createSession(
    transport({
      registry: async () => {
        throw forbidden('You are not allowed to see the module registry.');
      },
    }),
  );

  await session.boot();
  assert.equal(session.status.value, 'authenticated');
  assert.equal(session.registry.value, null);
  assert.equal(session.registryFailure.value?.forbidden, true);
  assert.equal(
    session.registryFailure.value?.envelope.message,
    'You are not allowed to see the module registry.',
  );
});

test('a registry that fails otherwise is an error state with the server\'s sentence', async () => {
  const session = createSession(
    transport({
      registry: async () => {
        throw new ApiError(500, { status: 0, message: 'An unexpected error occurred.', httpStatus: 500 });
      },
    }),
  );

  await session.boot();
  assert.equal(session.status.value, 'authenticated');
  assert.equal(session.registryFailure.value?.forbidden, false);
  assert.equal(session.registryFailure.value?.envelope.message, 'An unexpected error occurred.');
});

test('a profile that fails for another reason stops the boot, and says which', async () => {
  const session = createSession(
    transport({
      profile: async () => {
        throw new ApiError(500, { status: 0, message: 'An unexpected error occurred.', httpStatus: 500 });
      },
    }),
  );

  await session.boot();
  assert.equal(session.status.value, 'failed');
  assert.equal(session.bootFailure.value?.message, 'An unexpected error occurred.');
});

test('signing in loads the registry in the same breath', async () => {
  const session = createSession(transport({ hasKey: () => false }));
  await session.boot();
  assert.equal(session.status.value, 'anonymous');

  await session.signIn({ username: 'ada@example.test', password: 'secret' });
  assert.equal(session.status.value, 'authenticated');
  assert.equal(session.registry.value?.modules.length, 1);
});

test('signing out forgets everything the tab was holding', async () => {
  let signedOut = false;
  const session = createSession(transport({ signOut: async () => (signedOut = true) }));
  await session.boot();

  await session.signOut();
  assert.equal(signedOut, true);
  assert.equal(session.status.value, 'anonymous');
  assert.equal(session.identity.value, null);
  assert.equal(session.registry.value, null);
});

test('reloading the registry is a fresh question, not a cached answer', async () => {
  let answer = 0;
  const session = createSession(
    transport({
      registry: async () => {
        answer += 1;
        return answer === 1 ? MODULES : { schema: 1, modules: [] };
      },
    }),
  );

  await session.boot();
  assert.equal(session.registry.value?.modules.length, 1);

  await session.reloadRegistry();
  assert.equal(session.registry.value?.modules.length, 0);
});
