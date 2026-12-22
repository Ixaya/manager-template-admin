<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { MgrState } from '@ixaya/manager-ui-vue';
import type { ModuleSlotEntry } from '@ixaya/manager-ui-vue';

import type { Transport } from '../src/api.ts';
import { OVERVIEW_PATH, hrefFor, normalizePath } from '../src/router.ts';
import type { RegistryView } from '../src/types.ts';
import SignInView from '../src/views/SignInView.vue';
import AdminShell from '../shell/AdminShell.vue';
import { createDemoStore } from './store.ts';
import ModulesView from './views/ModulesView.vue';
import RbacView from './views/RbacView.vue';
import SessionsView from './views/SessionsView.vue';

/**
 * The demo panel: the template's own shell, sign-in screen and transport, over
 * the API of the origin that serves it.
 *
 * Three screens, and the origin decides what is in them:
 *
 *   `#/`         the ten modules it has installed and migrated (installed endpoint);
 *   `#/rbac`     three permissioned calls, printed with the answer the server gave;
 *   `#/sessions` the devices the seed has open (overview endpoint).
 *
 * `src/App.vue` — the product's — is untouched: this is a second entry
 * (`vite.panel.config.ts`) over the same components, which is what the template
 * promises a deployment can do.
 */
defineOptions({ name: 'DemoPanelApp' });

const props = defineProps<{ transport: Transport }>();

const store = createDemoStore(props.transport);
const path = ref(normalizePath(window.location.hash));

const view = computed<'modules' | 'rbac' | 'sessions' | 'unknown'>(() => {
  if (path.value === OVERVIEW_PATH) return 'modules';
  if (path.value === '/rbac') return 'rbac';
  if (path.value === '/sessions') return 'sessions';
  return 'unknown';
});

/**
 * The two entries this panel adds to the shell's primary band. "Overview" is the
 * shell's own and is the module catalogue here, so it is not repeated.
 *
 * The routes are declared for the same reason the registry declares them: so the
 * shell can mark the entry being read with `aria-current="page"`.
 */
const entries: ModuleSlotEntry[] = [
  { id: 'panel.rbac', label: 'Access & RBAC', href: hrefFor('/rbac'), order: 100, module: 'panel' },
  { id: 'panel.sessions', label: 'Sessions', href: hrefFor('/sessions'), order: 110, module: 'panel' },
];

const shellRegistry = computed<RegistryView>(() => ({
  modules: [],
  slots: { 'admin.nav.primary': entries },
  routes: [
    { path: '/rbac', label: 'Access & RBAC', permission: null, module: 'panel' },
    { path: '/sessions', label: 'Sessions', permission: null, module: 'panel' },
  ],
}));

const titles: Record<string, string> = {
  modules: 'Modules',
  rbac: 'Access & RBAC',
  sessions: 'Sessions',
  unknown: 'Not found',
};

function onHashChange(): void {
  path.value = normalizePath(window.location.hash);
}

async function signOut(): Promise<void> {
  await store.signOut();
  window.location.hash = hrefFor(OVERVIEW_PATH);
}

watch(
  [view, () => store.status.value],
  () => {
    document.title =
      store.status.value === 'authenticated' ? `${titles[view.value]} — Manager demo` : 'Manager demo — sign in';
  },
  { immediate: true },
);

onMounted(() => {
  window.addEventListener('hashchange', onHashChange);
  void store.boot();
});

onBeforeUnmount(() => window.removeEventListener('hashchange', onHashChange));
</script>

<template>
  <div v-if="store.status.value === 'checking'" class="admin-boot">
    <main id="main" class="admin-boot__inner">
      <MgrState
        variant="loading"
        title="Checking your session"
        description="The panel shows nothing until the server confirms who is asking."
      />
    </main>
  </div>

  <div v-else-if="store.status.value === 'failed'" class="admin-boot">
    <main id="main" class="admin-boot__inner">
      <MgrState variant="error" :error="store.bootFailure.value" @action="store.boot" />
    </main>
  </div>

  <div v-else-if="store.status.value === 'anonymous'" class="panel-signin">
    <div class="panel-signin__banner">
      <p>
        <strong>Living demo.</strong> Two accounts, both public by design — the database behind them is reseeded every
        hour and holds no data of any client.
      </p>
      <ul>
        <li>
          <span class="admin-code">demo.admin@example.com</span> / <span class="admin-code">DemoAdmin2026</span> —
          administrator: the three calls on <em>Access &amp; RBAC</em> answer 200.
        </li>
        <li>
          <span class="admin-code">demo.viewer@example.com</span> / <span class="admin-code">DemoViewer2026</span> —
          member: the write probe answers <span class="admin-code">401 User not authorized</span>, and the panel shows
          that refusal instead of hiding the button.
        </li>
      </ul>
    </div>
    <SignInView :session="store" :registry="null" />
  </div>

  <AdminShell
    v-else-if="store.identity.value"
    :user="store.identity.value"
    :registry="shellRegistry"
    :path="path"
    @sign-out="signOut"
  >
    <ModulesView
      v-if="view === 'modules'"
      :installed="store.installed.value"
      :overview="store.overview.value"
      :loading="store.loading.value"
      :failure="store.failure.value"
      @retry="store.reload"
    />

    <RbacView v-else-if="view === 'rbac'" :store="store" />

    <SessionsView
      v-else-if="view === 'sessions'"
      :overview="store.overview.value"
      :loading="store.loading.value"
      :failure="store.failure.value"
      @retry="store.reload"
    />

    <MgrState
      v-else
      variant="empty"
      title="This page does not exist"
      :description="`The demo panel has three screens: the module catalogue, access and RBAC, and the sessions of this origin. ${path} is not one of them.`"
    />
  </AdminShell>
</template>
