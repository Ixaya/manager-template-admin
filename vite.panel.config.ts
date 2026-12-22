import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

/**
 * The build of the demo panel — the second entry this package ships.
 *
 * `root` is `panel/` so the published tree is exactly `index.html` plus
 * `assets/`, which is what a deployment copies under `/panel/` of an origin.
 * `PANEL_BASE` is the mount point, and every asset path carries it: the same
 * build works at `/panel/` today and at `/` tomorrow without a code change.
 *
 * No proxy, no server render: the panel talks to the API by absolute path, on
 * the origin that serves it (`API_BASE` in `src/config.ts` is empty).
 */
const root = fileURLToPath(new URL('./panel', import.meta.url));

export default defineConfig({
  root,
  base: process.env.PANEL_BASE ?? '/panel/',
  publicDir: false,
  plugins: [vue()],
  resolve: {
    /* The UI package and the tokens are linked with `file:`: resolving through
       the symlink keeps their own `vue` import pointing at this project's copy. */
    preserveSymlinks: true,
    dedupe: ['vue'],
  },
  build: {
    manifest: true,
    outDir: process.env.PANEL_OUT_DIR ?? `${root}/../dist-panel`,
    emptyOutDir: true,
    target: 'es2022',
    /* No `input`: with `root` at `panel/`, Vite's default is the `index.html` in
       there, which is the only document this entry has. */
  },
});
