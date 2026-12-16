/**
 * The browser entry of the backoffice.
 *
 * There is no server render of this surface and there is not going to be one: the
 * only file a cache can serve is this shell with an empty container, and every
 * screen after it is built from the API's answer.
 *
 * The transport is injected rather than imported so the demo build runs the same
 * application over recorded answers. Nothing else changes between the two builds.
 */
import { createApp } from 'vue';

import App from './App.vue';
import { createTransport } from './transport.ts';

import '@ixaya/manager-design-tokens/css';
import '@ixaya/manager-ui-vue/css';
import '../shell/admin.css';
import '../theme/tokens.css';

const container = document.getElementById('app');
if (!container) {
  throw new Error('manager-template-admin: the document has no #app container');
}

createApp(App, { transport: createTransport() }).mount(container);
