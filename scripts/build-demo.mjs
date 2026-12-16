/**
 * `npm run build:demo` — the demonstration, assembled into something publishable.
 *
 * Three steps, in this order, because each one can invalidate the previous:
 *
 *   1. build the fixture bundles and write the registry that declares them;
 *   2. build the application over the recorded transport;
 *   3. assemble `publish/` with the layout the published base expects, and verify
 *      from the SERVED bytes that every declared integrity is what it says —
 *      except the one that is deliberately wrong, which must NOT match.
 *
 * Step 3 is the point. A demo of an integrity check that has never hashed a file
 * proves nothing, so the check runs here against the same bytes the browser will
 * fetch.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const BASE = (process.env.DEMO_BASE ?? '/templates/admin/').replace(/\/*$/, '/');
const OUT = process.env.DEMO_OUT_DIR ?? path.join(os.tmpdir(), 'manager-template-admin-demo');
const PUBLISH = process.env.PUBLISH_DIR ?? path.join(os.tmpdir(), 'manager-template-admin-publish');
const PREFIX = BASE.replace(/^\//, '').replace(/\/$/, '');

function readable(bytes) {
  return `${(bytes / 1024).toFixed(1)} kB`;
}

function sha384Base64(bytes) {
  return `sha384-${createHash('sha384').update(bytes).digest('base64')}`;
}

console.log('demo: fixture bundles');
execFileSync(process.execPath, [path.join(root, 'demo/build-fixtures.mjs')], { cwd: root, stdio: 'inherit' });

console.log(`\ndemo: application (base ${BASE})`);
execFileSync(path.join(root, 'node_modules/.bin/vite'), ['build', '--config', 'vite.demo.config.ts'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, DEMO_BASE: BASE },
});

await rm(OUT + '/.vite', { recursive: true, force: true });
await rm(PUBLISH, { recursive: true, force: true });

/* The published layout: everything the base points at, under one directory. */
await mkdir(path.join(PUBLISH, PREFIX), { recursive: true });
await cp(path.join(OUT, 'demo/index.html'), path.join(PUBLISH, PREFIX, 'index.html'));
await cp(path.join(OUT, 'assets'), path.join(PUBLISH, PREFIX, 'assets'), { recursive: true });
await cp(path.join(OUT, 'modules'), path.join(PUBLISH, PREFIX, 'modules'), { recursive: true });

/* ------------------------------------------------------- the integrity check */

const registry = JSON.parse(await readFile(path.join(root, 'demo/generated/registry.json'), 'utf8'));
const problems = [];
const rows = [];

for (const [name, module] of Object.entries(registry.modules)) {
  const served = path.join(PUBLISH, PREFIX, 'modules', name, 'bundle.js');
  const bytes = await readFile(served);
  const servedDigest = sha384Base64(bytes);
  const declared = module.frontend.integrity;
  const tampered = name === 'notes';

  if (tampered && declared === servedDigest) {
    problems.push(`${name}: the declared integrity matches the served bundle — the refusal has nothing to refuse`);
  }
  if (!tampered && declared !== servedDigest) {
    problems.push(`${name}: the declared integrity ${declared} is not the served bytes ${servedDigest}`);
  }

  console.log(
    `  ${name.padEnd(9)} served ${servedDigest.slice(0, 18)}… declared ${declared.slice(0, 18)}… ` +
      `${tampered ? 'REFUSED on purpose' : 'matches'}`,
  );
}

async function everyFile(directory, prefix = '') {
  const found = [];
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, item.name);
    if (item.isDirectory()) found.push(...(await everyFile(absolute, `${prefix}${item.name}/`)));
    else found.push({ name: `${prefix}${item.name}`, absolute });
  }
  return found;
}

const files = await everyFile(PUBLISH);
let total = 0;
let totalGzip = 0;
for (const file of files) {
  const bytes = (await stat(file.absolute)).size;
  const gzip = gzipSync(await readFile(file.absolute)).length;
  total += bytes;
  totalGzip += gzip;
  rows.push({ name: file.name, bytes, gzip });
}

const html = await readFile(path.join(PUBLISH, PREFIX, 'index.html'), 'utf8');
if (!html.includes(`${BASE}assets/`)) problems.push(`index.html does not point at ${BASE}assets/`);
if (!/<html lang="en"/.test(html)) problems.push('index.html does not declare its language');

if (problems.length > 0) {
  console.error('\ndemo: refused:');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

console.log('\ndemo: what is published');
for (const row of rows.sort((left, right) => right.bytes - left.bytes)) {
  console.log(`  ${row.name.padEnd(44)} ${readable(row.bytes).padStart(9)}${row.gzip ? `  gzip ${readable(row.gzip).padStart(9)}` : ''}`);
}
console.log(`  ${'total'.padEnd(44)} ${readable(total).padStart(9)}  gzip ${readable(totalGzip).padStart(9)}`);

await writeFile(
  path.join(PUBLISH, 'report.json'),
  `${JSON.stringify({ base: BASE, files: rows, total, total_gzip: totalGzip, tampered: 'notes' }, null, 2)}\n`,
);

console.log(
  `\ndemo: ok — ${files.length} file(s) under ${BASE}. ` +
    `${Object.keys(registry.modules).length} module bundles verified from the served bytes, ` +
    '1 of them refused on purpose. Publish with: rsync publish/ <site>/public/',
);
