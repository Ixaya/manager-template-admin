import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ApiError, createHttpTransport } from '../src/api.ts';
import { SchemaError } from '../src/registry.ts';

/**
 * The client. What it sends, what it stores, and how it turns an answer into
 * something a screen can render.
 *
 * The envelope cases are the framework's own: a 401 for a missing session, a 403
 * with the sentence the controller wrote, and a production 5xx that says
 * `An unexpected error occurred.` and nothing else.
 */

interface Call {
  url: string;
  init: RequestInit;
}

function fakeFetch(answers: { status: number; body: unknown }[], calls: Call[] = []): typeof fetch {
  let index = 0;
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    const answer = answers[index++] ?? { status: 500, body: { status: 0, message: 'no answer left' } };
    return new Response(JSON.stringify(answer.body), {
      status: answer.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
}

const LOGIN_OK = {
  status: 1,
  response: {
    profile: { id: 7, email: 'ada@example.test', first_name: 'Ada' },
    api_key: 'key-abc',
  },
};

test('the login goes in as a form, with the username the endpoint reads', async () => {
  const calls: Call[] = [];
  const transport = createHttpTransport({ fetchImpl: fakeFetch([{ status: 200, body: LOGIN_OK }], calls) });

  const result = await transport.signIn({ username: 'ada@example.test', password: 'secret' });

  assert.equal(calls[0]?.url, '/auth/api/login');
  assert.equal(calls[0]?.init.method, 'POST');
  assert.equal(
    (calls[0]?.init.headers as Record<string, string>)['Content-Type'],
    'application/x-www-form-urlencoded',
  );
  assert.equal(calls[0]?.init.body, 'username=ada%40example.test&password=secret');
  assert.equal(result.apiKey, 'key-abc');
  assert.equal(transport.hasKey(), true);
});

test('the key is added to every later request and never appears in the body', async () => {
  const calls: Call[] = [];
  const transport = createHttpTransport({
    fetchImpl: fakeFetch(
      [
        { status: 200, body: LOGIN_OK },
        { status: 200, body: { status: 1, response: { pages: [] } } },
      ],
      calls,
    ),
  });

  await transport.signIn({ username: 'ada@example.test', password: 'secret' });
  await transport.request('/wiki/api/pages');

  assert.equal((calls[1]?.init.headers as Record<string, string>)['X-API-KEY'], 'key-abc');
  assert.equal(calls[1]?.init.body, undefined);
});

test('signing out drops the key even when the server is not there to revoke it', async () => {
  const transport = createHttpTransport({
    fetchImpl: fakeFetch([
      { status: 200, body: LOGIN_OK },
      { status: 500, body: { status: 0, message: 'An unexpected error occurred.' } },
    ]),
  });

  await transport.signIn({ username: 'ada@example.test', password: 'secret' });
  await transport.signOut();
  assert.equal(transport.hasKey(), false);
});

test('a 401 is an unauthenticated session, and the sentence is the server\'s', async () => {
  const transport = createHttpTransport({
    fetchImpl: fakeFetch([{ status: 401, body: { status: 0, message: 'Username/password incorrect' } }]),
  });

  await assert.rejects(transport.signIn({ username: 'a', password: 'b' }), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.isUnauthenticated, true);
    assert.equal(error.envelope.message, 'Username/password incorrect');
    return true;
  });
});

test('a 403 keeps the message and the diagnostics the controller wrote', async () => {
  const transport = createHttpTransport({
    fetchImpl: fakeFetch([
      { status: 403, body: { status: 0, message: 'You are not allowed to see the audit trail.', error: { class: 'E_FORBIDDEN' } } },
    ]),
  });

  await assert.rejects(transport.request('/invoices/api/audit'), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.isForbidden, true);
    assert.equal(error.envelope.message, 'You are not allowed to see the audit trail.');
    assert.equal(error.envelope.error?.class, 'E_FORBIDDEN');
    return true;
  });
});

test('a suppressed 5xx is rendered as the one generic sentence it is', async () => {
  const transport = createHttpTransport({
    fetchImpl: fakeFetch([{ status: 500, body: { status: 0, message: 'An unexpected error occurred.' } }]),
  });

  await assert.rejects(transport.registry(), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.envelope.message, 'An unexpected error occurred.');
    assert.equal(error.envelope.error, undefined);
    return true;
  });
});

test('a browser that cannot reach the API says that, not "500"', async () => {
  const transport = createHttpTransport({
    fetchImpl: (async () => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch,
  });

  await assert.rejects(transport.profile(), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.isNetwork, true);
    assert.match(error.envelope.message, /could not be reached/);
    return true;
  });
});

test('a registry of another schema is refused by the client, before any screen sees it', async () => {
  const transport = createHttpTransport({
    fetchImpl: fakeFetch([{ status: 200, body: { status: 1, response: { schema: 9, modules: [] } } }]),
  });

  await assert.rejects(transport.registry(), SchemaError);
});

test('the payload of a successful request is unwrapped from `response`', async () => {
  const transport = createHttpTransport({
    fetchImpl: fakeFetch([{ status: 200, body: { status: 1, response: { pages: [{ id: 'p-1' }] } } }]),
  });

  const payload = await transport.request<{ pages: { id: string }[] }>('/wiki/api/pages');
  assert.deepEqual(payload, { pages: [{ id: 'p-1' }] });
});
