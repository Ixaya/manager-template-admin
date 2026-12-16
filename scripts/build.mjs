/**
 * `npm run build` for the default backoffice template.
 *
 * Vite compiles; this script decides whether what came out is shippable. Five
 * checks, and each one is a promise the card makes, so each one fails the build:
 *
 *   1. the published HTML is a shell — the container carries no data;
 *   2. it is not indexable, and it declares its language;
 *   3. the asset paths carry the mount point, so the same build works at `/` and
 *      under a prefix;
 *   4. the module host is NOT in the initial load: whoever only signs in never
 *      downloads the code that executes a third-party bundle;
 *   5. no byte of the demonstration is in the product build.
 *
 * Then it prints what is published, with the weight of each chunk, because "it
 * builds" and "it is small" are different claims.
 */
import { execFileSync } from 'node:child_process';
import { readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(root, process.env.ADMIN_OUT_DIR ?? 'dist');
const BASE = (process.env.ADMIN_BASE ?? '/').replace(/\/*$/, '/');

function readable(bytes) {
  return `${(bytes / 1024).toFixed(1)} kB`;
}

console.log(`build: bundle (base ${BASE})`);
execFileSync(path.join(root, 'node_modules/.bin/vite'), ['build'], { cwd: root, stdio: 'inherit' });

const manifest = JSON.parse(await readFile(path.join(OUT, '.vite/manifest.json'), 'utf8'));
/* The manifest is how the build learns the hashed names; it is not published. */
await rm(path.join(OUT, '.vite'), { recursive: true, force: true });

const html = await readFile(path.join(OUT, 'index.html'), 'utf8');
const problems = [];

/* 1. A shell, with nothing to serve to the wrong person. */
const container = /<div id="app">([\s\S]*?)<\/div>/.exec(html);
if (!container) problems.push('index.html has no #app container');
else if (container[1].trim() !== '') {
  problems.push(`index.html ships ${JSON.stringify(container[1].trim().slice(0, 40))} inside #app: a shared cache would serve it`);
}

/* 2. Signed-in surface: never indexed, never cached, and it says what it is. */
if (!/<meta name="robots" content="noindex/.test(html)) problems.push('index.html does not declare noindex');
if (!/<html lang="en"/.test(html)) problems.push('index.html does not declare its language');

/* 3. The same build works at the root of a project and under a prefix. */
if (BASE !== '/' && !html.includes(`${BASE}assets/`)) {
  problems.push(`the asset paths do not carry the mount point ${BASE}`);
}

/* 4. The host that runs third-party code is loaded on demand, and so is its view. */
const entryKey = Object.keys(manifest).find((key) => manifest[key].isEntry);
if (!entryKey) problems.push('the manifest has no entry');
const entry = entryKey ? manifest[entryKey] : null;
const entryChunkFile = entry?.file ?? '';
const entryChunk = entryChunkFile
  ? await readFile(path.join(OUT, entryChunkFile), 'utf8').catch(() => '')
  : '';

const hostKey = Object.keys(manifest).find((key) => manifest[key].name === 'module-host');
const moduleViewKey = Object.keys(manifest).find((key) => key.includes('views/ModuleView.vue'));
const hostEntry = hostKey ? manifest[hostKey] : undefined;
const moduleViewEntry = moduleViewKey ? manifest[moduleViewKey] : undefined;

if (!hostEntry) problems.push('the module host is not its own chunk: it would be in the initial load');
if (!moduleViewEntry) problems.push('the module view is not in the build at all');
if (moduleViewEntry && !moduleViewEntry.isDynamicEntry) {
  problems.push('ModuleView is not a dynamic entry: the host would be in the initial load');
}
if (entry && moduleViewKey && !(entry.dynamicImports ?? []).includes(moduleViewKey)) {
  problems.push('the entry does not declare ModuleView as a dynamic import');
}
const entryStatic = (entry?.imports ?? []).map((key) => manifest[key]?.file ?? key);
for (const chunk of [hostEntry, moduleViewEntry]) {
  if (chunk && entryStatic.includes(chunk.file)) {
    problems.push(`${chunk.file} is statically imported by the entry chunk: it is not loaded on demand`);
  }
}
if (moduleViewEntry && hostKey && !(moduleViewEntry.imports ?? []).includes(hostKey)) {
  problems.push('the module view does not pull the host chunk: the split is not the one this build claims');
}
if (entryChunk !== '' && !entryChunk.includes('Overview')) {
  problems.push('the entry chunk does not carry the first screens: the split is not the one this build claims');
}

/* 5. Nothing of the demonstration ships in the product. */
const DEMO_MARKERS = ['Demonstration build', 'demo-bar', 'manager-template-admin:demo', 'INTEGRITY CHECK BYPASSED'];
async function everyFile(directory, prefix = '') {
  const rows = [];
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, item.name);
    if (item.isDirectory()) rows.push(...(await everyFile(absolute, `${prefix}${item.name}/`)));
    else rows.push({ name: `${prefix}${item.name}`, absolute });
  }
  return rows;
}
const published = await everyFile(OUT);
for (const file of published) {
  if (!/\.(js|css|html|json)$/.test(file.name)) continue;
  const text = await readFile(file.absolute, 'utf8');
  for (const marker of DEMO_MARKERS) {
    if (text.includes(marker)) problems.push(`${file.name} carries the demonstration marker "${marker}"`);
  }
}

/* The module bundles the demo serves must never be inside the product build. */
if (existsSync(path.join(OUT, 'modules'))) {
  problems.push('the build published demo module bundles: they are served by their own origin, not compiled here');
}

if (problems.length > 0) {
  console.error('\nbuild: the output was refused:');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

/* ---------------------------------------------------------------- the report */

let total = 0;
let totalGzip = 0;
const rows = [];
for (const file of published) {
  const bytes = (await stat(file.absolute)).size;
  const gzip = gzipSync(await readFile(file.absolute)).length;
  rows.push({ name: file.name, bytes, gzip });
  total += bytes;
  totalGzip += gzip;
}

console.log('\nbuild: what is published');
for (const row of rows.sort((left, right) => right.bytes - left.bytes)) {
  console.log(`  ${row.name.padEnd(38)} ${readable(row.bytes).padStart(9)}  gzip ${readable(row.gzip).padStart(9)}`);
}
console.log(`  ${'total'.padEnd(38)} ${readable(total).padStart(9)}  gzip ${readable(totalGzip).padStart(9)}`);

const lazyBytes = rows
  .filter((row) => row.name.endsWith('.js') && (row.name.includes('module-host') || row.name.includes('ModuleView')))
  .reduce((sum, row) => sum + row.bytes, 0);

console.log(
  `build: ok — ${rows.length} file(s). Chunks: entry ${entryChunkFile || '?'}, ` +
    `module host ${hostEntry?.file ?? '?'} (${readable(lazyBytes)} not in the initial load, loaded on navigation). ` +
    'Container empty, noindex declared, no demonstration code.',
);

/* The report the card asks for: weights, per chunk, next to the sources. */
const report = {
  base: BASE,
  entry: entryChunkFile,
  module_host: hostEntry?.file ?? null,
  module_view: moduleViewEntry?.file ?? null,
  rows,
  total,
  total_gzip: totalGzip,
  lazy_bytes: lazyBytes,
};
await writeFile(path.join(root, 'build-report.json'), `${JSON.stringify(report, null, 2)}\n`);
