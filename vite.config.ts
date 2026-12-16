import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

/**
 * The backoffice bundle.
 *
 * `base` is the mount point: the same build works at the root of a project and
 * under a prefix on a shared host, because every asset path carries it. The
 * template is served as static files and talks to the API by absolute path, so
 * there is no proxy here and no server render anywhere.
 *
 * The views are split on purpose (see `scripts/build.mjs`, which fails the build
 * if they are not): the sign-in screen a person sees first never downloads the
 * module host, and the host — the only code that fetches and executes a
 * third-party bundle — is not in the initial chunk.
 */
export default defineConfig({
  base: process.env.ADMIN_BASE ?? '/',
  plugins: [vue()],
  resolve: {
    /* The UI package and the tokens are linked with `file:`: resolving through
       the symlink keeps their own `vue` import pointing at this project's copy. */
    preserveSymlinks: true,
    dedupe: ['vue'],
  },
  build: {
    manifest: true,
    outDir: process.env.ADMIN_OUT_DIR ?? 'dist',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      input: 'index.html',
      output: {
        /* One chunk per module family: the module host is named, so a build
           report can prove it is loaded on demand and not with the entry. */
        manualChunks(id: string) {
          if (id.includes('/src/host.ts')) return 'module-host';
          return undefined;
        },
      },
    },
  },
});
