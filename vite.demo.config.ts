import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import os from 'node:os';
import path from 'node:path';

/**
 * The demonstration build: the same application, mounted with a recorded
 * transport, plus the bar that switches scenario.
 *
 * `DEMO_BASE` is where it is published — `/templates/admin/` on manager.ixaya.org
 * — because the demo is opened from a documentation site, not from the root of a
 * host. The module bundles live in `demo/public/`, which is the build's public
 * directory: they are copied as they are, not compiled into the application.
 *
 * The output goes OUTSIDE the package by default: a build artefact inside a
 * template directory is a compiled copy of the tokens living where the contract
 * says only `theme/tokens.css` may compose them (`validate-template`, T13), and
 * the gate is right about that.
 */
export default defineConfig({
  base: process.env.DEMO_BASE ?? '/',
  publicDir: 'demo/public',
  plugins: [vue()],
  resolve: {
    preserveSymlinks: true,
    dedupe: ['vue'],
  },
  build: {
    outDir: process.env.DEMO_OUT_DIR ?? path.join(os.tmpdir(), 'manager-template-admin-demo'),
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      input: 'demo/index.html',
      output: {
        manualChunks(id: string) {
          if (id.includes('/src/host.ts')) return 'module-host';
          return undefined;
        },
      },
    },
  },
});

