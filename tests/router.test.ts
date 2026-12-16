import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildRegistryView } from '../src/registry.ts';
import {
  activeHref,
  hrefFor,
  moduleOfPath,
  normalizePath,
  resolvePath,
  routesOfModule,
} from '../src/router.ts';
import type { RegistryView } from '../src/types.ts';

/**
 * The route table, and the two rules the card asks for:
 *
 *  - a route exists for a person only if the registry named it, so a module turned
 *    off — or a route this account may not open — is not in the table at all;
 *  - a path that reaches into a module the person can see, but into a route the
 *    server did not open, is handed to that module so its own request can be the
 *    one that is refused.
 */

const view: RegistryView = buildRegistryView({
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
    {
      name: 'invoices',
      version: '0.2.0',
      contract: 1,
      frontend: {
        package: null,
        version: null,
        entry: 'https://cdn.example.test/invoices.js',
        integrity: 'sha384-AAAA',
        surfaces: ['admin'],
        routes: [
          { path: '/invoices', label: 'Invoices', permission: 'invoices.read' },
          { path: '/invoices/audit', label: 'Audit trail', permission: 'invoices.audit' },
        ],
        slots: ['admin.nav.primary', 'admin.nav.secondary'],
      },
    },
  ],
});

test('a path is normalized the way a browser writes it', () => {
  assert.equal(normalizePath('#/wiki'), '/wiki');
  assert.equal(normalizePath('/wiki/'), '/wiki');
  assert.equal(normalizePath('wiki'), '/wiki');
  assert.equal(normalizePath('#/wiki?tab=2'), '/wiki');
  assert.equal(normalizePath(''), '/');
  assert.equal(normalizePath('#/'), '/');
  assert.equal(normalizePath('/'), '/');
});

test('the address of a screen is the one the navigation writes', () => {
  assert.equal(hrefFor('/invoices/audit'), '#/invoices/audit');
  assert.equal(normalizePath(hrefFor('/wiki')), '/wiki');
});

test('the root is the overview, and the overview is not a module', () => {
  assert.deepEqual(resolvePath('/', view), { kind: 'overview' });
  assert.deepEqual(resolvePath('#/', view), { kind: 'overview' });
});

test('a route the registry named resolves to the module that published it', () => {
  const resolved = resolvePath('#/invoices/audit', view);
  assert.equal(resolved.kind, 'module');
  if (resolved.kind !== 'module') return;
  assert.equal(resolved.module, 'invoices');
  assert.equal(resolved.label, 'Audit trail');
  assert.equal(resolved.permission, 'invoices.audit');
});

test('turning a module off takes its routes out of the table, not just out of the menu', () => {
  const withoutInvoices: RegistryView = {
    ...view,
    modules: view.modules.filter((module) => module.name !== 'invoices'),
    routes: view.routes.filter((route) => route.module !== 'invoices'),
    slots: {
      'admin.nav.primary': (view.slots['admin.nav.primary'] ?? []).filter((entry) => entry.module !== 'invoices'),
    },
  };

  assert.equal(routesOfModule(withoutInvoices, 'invoices').length, 0);
  assert.deepEqual(resolvePath('#/invoices', withoutInvoices), { kind: 'unknown' });
  assert.deepEqual(resolvePath('#/wiki', withoutInvoices).kind, 'module');
  assert.equal(moduleOfPath('/invoices', withoutInvoices), null);
});

test('a route the server closed is not in the table either — and forcing it reaches the module', () => {
  /* The reader account: `/invoices` arrived, `/invoices/audit` did not. */
  const reader: RegistryView = {
    ...view,
    routes: view.routes.filter((route) => route.path !== '/invoices/audit'),
    slots: {
      ...view.slots,
      'admin.nav.secondary': (view.slots['admin.nav.secondary'] ?? []).filter(
        (entry) => entry.href !== '#/invoices/audit',
      ),
    },
  };

  assert.deepEqual(resolvePath('#/invoices/audit', reader), {
    kind: 'module-refused',
    module: 'invoices',
    path: '/invoices/audit',
  });
  assert.equal(
    reader.slots['admin.nav.secondary']?.some((entry) => entry.href === '#/invoices/audit'),
    false,
    'the entry is gone from the navigation too',
  );
  /* What the template does NOT do: claim the route exists. It mounts the module
     and the server's 403 is what the screen renders. */
  assert.equal(activeHref('/invoices/audit', reader), null);
});

test('a path no module claims is not found, and not guessed at', () => {
  assert.deepEqual(resolvePath('#/nowhere', view), { kind: 'unknown' });
  assert.deepEqual(resolvePath('#/invoiceses', view), { kind: 'unknown' });
});

test('a deep path under a module the person can see belongs to that module', () => {
  assert.deepEqual(resolvePath('#/invoices/2026/12', view), {
    kind: 'module-refused',
    module: 'invoices',
    path: '/invoices/2026/12',
  });
});

test('without a registry nothing is in the table but the overview', () => {
  assert.deepEqual(resolvePath('#/wiki', null), { kind: 'unknown' });
  assert.deepEqual(resolvePath('#/', null), { kind: 'overview' });
});

test('the current entry is the one whose screen is open', () => {
  assert.equal(activeHref('/wiki', view), '#/wiki');
  assert.equal(activeHref('/invoices', view), '#/invoices');
  assert.equal(activeHref('/', view), null);
});
