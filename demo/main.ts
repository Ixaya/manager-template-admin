/**
 * The browser entry of the demonstration.
 *
 * It mounts the SAME `App.vue` the product builds, with a transport that answers
 * what a running Manager instance answered. Nothing in `src/` knows this file
 * exists, and `scripts/build-demo.mjs` fails if the production build contains a
 * byte of it.
 */
import { createApp } from 'vue';

import App from '../src/App.vue';
import { applyUrlOverrides, demo } from './control.ts';
import { mountDemoBar } from './bar.ts';
import { createTransport } from './transport.ts';

import '@ixaya/manager-design-tokens/css';
import '@ixaya/manager-ui-vue/css';
import '../shell/admin.css';
import '../theme/tokens.css';
import './demo.css';

applyUrlOverrides();
mountDemoBar();

const container = document.getElementById('app');
if (!container) {
  throw new Error('manager-template-admin demo: the document has no #app container');
}

createApp(App, { transport: createTransport() }).mount(container);

/* The demonstration is signed in from the first screen when the visitor comes
   back to it: the bar's "Sign out" is the way to see the real sign-in screen. */
if (demo.signedIn) {
  document.documentElement.dataset.demoAccount = demo.account;
}
