/**
 * The entry of the demo panel.
 *
 * Same application, same transport, same shell; a different entry document and
 * a different mount point. `src/main.ts` (the product's) is untouched: a
 * deployment that wants the panel at `/panel/` builds this file instead.
 */
import { createApp } from 'vue';

import { createTransport } from '../src/transport.ts';
import PanelApp from './PanelApp.vue';

import '@ixaya/manager-design-tokens/css';
import '@ixaya/manager-ui-vue/css';
import '../shell/admin.css';
import '../theme/tokens.css';
import './panel.css';

const container = document.getElementById('app');
if (!container) {
  throw new Error('manager-demo-panel: the document has no #app container');
}

createApp(PanelApp, { transport: createTransport() }).mount(container);
