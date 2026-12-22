import assert from 'node:assert/strict';
import { test } from 'node:test';

import { frameworkOf, isoTimestamp, modulesFromInstalled, sessionsOf } from '../panel/demo-api.ts';

/**
 * The demo panel reads three endpoints of the living origin. What it does with
 * those answers is pure, and it is here: which packages are modules, which row
 * of the seed is which device, and how a PostgreSQL timestamp becomes the ISO one
 * `MgrSessionList` formats.
 *
 * The fixtures are the answers measured on `https://manager-demo.ixaya.org` on
 * 2026-12-22 (ten modules, two devices), shortened to what each rule needs.
 */

const installed = {
  php_version: '8.3.38',
  packages: [
    { name: 'ixaya/manager', version: 'dev-master', type: 'library' },
    { name: 'ixaya/manager-module-demo', version: '0.1.5', type: 'ixaya-manager-module' },
    { name: 'ixaya/manager-module-wiki', version: '0.4.0', type: 'ixaya-manager-module' },
    { name: 'ixaya/manager-module-rbac', version: '0.2.1', type: 'ixaya-manager-module' },
  ],
};

test('the framework is not a module: only packages of type ixaya-manager-module are', () => {
  assert.deepEqual(
    modulesFromInstalled(installed).map((module) => module.name),
    ['demo', 'wiki', 'rbac'],
  );
  assert.equal(frameworkOf(installed)?.version, 'dev-master');
});

test('a module keeps the version Composer answered, and its package name', () => {
  const wiki = modulesFromInstalled(installed).find((module) => module.name === 'wiki');
  assert.equal(wiki?.version, '0.4.0');
  assert.equal(wiki?.packageName, 'ixaya/manager-module-wiki');
});

test('a package name without the vendor prefix is not truncated', () => {
  const odd = { php_version: '8.3.38', packages: [{ name: 'acme/wiki', version: '1.0.0', type: 'ixaya-manager-module' }] };
  assert.equal(modulesFromInstalled(odd)[0]?.name, 'acme/wiki');
});

test('the seed timestamp becomes ISO 8601 without moving the instant', () => {
  assert.equal(isoTimestamp('2026-12-22 13:17:24+00'), '2026-12-22T13:17:24+00:00');
  assert.equal(isoTimestamp('2026-12-22 13:17:24'), '2026-12-22T13:17:24');
});

test('a device row is read as it is: the label, and when it was opened', () => {
  const rows = [
    { user_id: 2, device_label: 'Demo — móvil (solo lectura)', auth_method: 'password', created_at: '2026-12-22 13:17:24+00' },
    { user_id: 1, device_label: 'Demo — escritorio', auth_method: 'password', created_at: '2026-12-22 13:20:02+00' },
  ];
  const sessions = sessionsOf(rows);

  assert.equal(sessions.length, 2);
  assert.equal(sessions[0]?.device, 'Demo — móvil (solo lectura)');
  assert.equal(sessions[0]?.lastSeen, '2026-12-22T13:17:24+00:00');
  assert.equal(sessions[1]?.id, '1:2026-12-22 13:20:02+00', 'the key is the pair the endpoint does carry');
  assert.equal(
    sessions.some((session) => session.current === true),
    false,
    'the endpoint does not say which row is this browser, so none is claimed',
  );
});

test('an empty session list is empty, not a made-up row', () => {
  assert.deepEqual(sessionsOf([]), []);
});
