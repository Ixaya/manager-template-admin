import assert from 'node:assert/strict';
import { test } from 'node:test';

import { RegistryShapeError, SchemaError, buildRegistryView, parseRegistry } from '../src/registry.ts';

/**
 * The registry reader. What it accepts, what it refuses, and what it makes of the
 * routes once accepted — including the rule that a first-level band gets one entry
 * per module and a secondary band gets one per route.
 */

const module = (name: string, overrides: Record<string, unknown> = {}) => ({
  name,
  version: '0.1.0',
  contract: 1,
  frontend: {
    package: `@ixaya/manager-module-${name}`,
    version: '0.1.0',
    entry: `https://cdn.example.test/${name}/bundle.js`,
    integrity: 'sha384-AAAA',
    surfaces: ['admin'],
    routes: [
      { path: `/${name}`, label: name, permission: `${name}.read` },
      { path: `/${name}/history`, label: `${name} history`, permission: `${name}.history` },
    ],
    slots: ['admin.nav.primary', 'admin.nav.secondary'],
    ...overrides,
  },
});

const envelope = (modules: unknown[], schema = 1) => ({
  status: 1,
  message: 'Module registry retrieved successfully.',
  response: { schema, modules },
});

test('the shipped envelope is read as it arrives', () => {
  const payload = parseRegistry(envelope([module('wiki')]));
  assert.equal(payload.schema, 1);
  assert.equal(payload.modules.length, 1);
  assert.equal(payload.modules[0]?.name, 'wiki');
  assert.equal(payload.modules[0]?.frontend.routes.length, 2);
});

test('a schema this template does not know is refused whole, by name', () => {
  assert.throws(
    () => parseRegistry(envelope([module('wiki')], 2)),
    (error: unknown) => error instanceof SchemaError && error.message.includes('schema 2'),
  );
});

test('a route that is not an absolute path is a contract break, not a guess', () => {
  assert.throws(
    () =>
      parseRegistry(
        envelope([module('wiki', { routes: [{ path: 'wiki', label: 'Wiki', permission: null }] })]),
      ),
    RegistryShapeError,
  );
});

test('an entry or an integrity that is missing is refused, with the field named', () => {
  assert.throws(
    () => parseRegistry(envelope([module('wiki', { entry: undefined })])),
    (error: unknown) => error instanceof RegistryShapeError && error.message.includes('frontend.entry'),
  );
});

test('a module that does not mount the admin surface is left out of the view', () => {
  const payload = parseRegistry(
    envelope([module('wiki'), module('portal-only', { surfaces: ['portal'] })]),
  );
  const view = buildRegistryView(payload);
  assert.deepEqual(
    view.modules.map((entry) => entry.name),
    ['wiki'],
  );
  assert.equal(
    view.routes.some((route) => route.module === 'portal-only'),
    false,
  );
});

test('the primary band gets one entry per module; the secondary band gets one per route', () => {
  const view = buildRegistryView(parseRegistry(envelope([module('wiki'), module('invoices')])));
  const primary = view.slots['admin.nav.primary'] ?? [];
  const secondary = view.slots['admin.nav.secondary'] ?? [];

  assert.equal(primary.length, 2, 'two modules, two first-level sections');
  assert.deepEqual(
    primary.map((entry) => entry.href),
    ['#/wiki', '#/invoices'],
  );
  assert.equal(secondary.length, 4, 'each module contributes both of its routes to the secondary band');
  assert.deepEqual(
    secondary.filter((entry) => entry.module === 'invoices').map((entry) => entry.label),
    ['invoices', 'invoices history'],
  );
});

test('an entry is addressed the way the router reads it, and names the module that owns it', () => {
  const view = buildRegistryView(parseRegistry(envelope([module('wiki')])));
  const [first] = view.slots['admin.nav.primary'] ?? [];
  assert.equal(first?.href, '#/wiki');
  assert.equal(first?.module, 'wiki');
  assert.equal(first?.id, 'wiki.wiki');
});

test('a route with no permission is kept: the registry decided it is open to a session', () => {
  const view = buildRegistryView(
    parseRegistry(envelope([module('wiki', { routes: [{ path: '/wiki', label: 'Wiki', permission: null }] })])),
  );
  assert.equal(view.routes[0]?.permission, null);
});

test('the bare response is accepted too, because a proxy may strip the envelope', () => {
  const payload = parseRegistry({ schema: 1, modules: [module('wiki')] });
  assert.equal(payload.modules.length, 1);
});

test('a payload that is not an object is refused instead of rendering nothing', () => {
  assert.throws(() => parseRegistry(null), RegistryShapeError);
  assert.throws(() => parseRegistry('<html>not json</html>'), RegistryShapeError);
});
