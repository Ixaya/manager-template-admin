<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { MgrState } from '@ixaya/manager-ui-vue';

import type { Transport } from '../src/api.ts';
import AdminShell from '../shell/AdminShell.vue';
import { PRODUCT_NAME } from './config.ts';
import { findModule, hrefFor, moduleOfPath, normalizePath, resolvePath } from './router.ts';
import { createSession } from './session.ts';
import type { FailureEnvelope, RegistryView } from './types.ts';
import OverviewView from './views/OverviewView.vue';
import SignInView from './views/SignInView.vue';
import UnknownView from './views/UnknownView.vue';

/**
 * The module host is loaded on demand, and the build enforces it
 * (`scripts/build.mjs`): whoever only signs in never downloads the code that runs
 * a third-party bundle. The first screen and the overview stay in the entry —
 * they are what a person sees before any navigation.
 */
const ModuleView = defineAsyncComponent(() => import('./views/ModuleView.vue'));

/**
 * The backoffice as a state machine.
 *
 * checking → anonymous | authenticated | failed, and back to anonymous when the
 * server says the key is gone. Nothing is drawn from the HTML file: the shell
 * appears only after the API confirms who is asking, so an anonymous visitor
 * never sees the shape of a backoffice, and a shared cache never holds one.
 */
defineOptions({ name: 'AdminApp' });

const props = defineProps<{ transport: Transport }>();

const session = createSession(props.transport);
const path = ref(normalizePath(window.location.hash));
const toasts = ref<{ id: number; message: string; tone: string }[]>([]);
let toastSeq = 0;

const resolved = computed(() => resolvePath(path.value, session.registry.value));
const registryForSlots = computed(() => session.registry.value);

/**
 * The shell draws before the registry answers, and after it fails: it is the frame
 * of the backoffice, and the answer it gets is the content's problem, not the
 * frame's. A shell that only exists when everything worked is a shell that hides
 * the one screen a person needs when nothing did.
 */
const EMPTY_VIEW: RegistryView = { modules: [], slots: {}, routes: [] };
const shellRegistry = computed<RegistryView>(() => session.registry.value ?? EMPTY_VIEW);

/** The module a path is being mounted from, when it is one. */
const activeModule = computed(() => {
  const name = moduleOfPath(path.value, session.registry.value);
  return name === null ? null : findModule(session.registry.value, name);
});

function onHashChange(): void {
  path.value = normalizePath(window.location.hash);
}

function navigate(next: string): void {
  const target = hrefFor(next);
  if (window.location.hash === target) {
    path.value = normalizePath(target);
    return;
  }
  window.location.hash = target;
}

function notify(message: string, tone: 'info' | 'success' | 'warning' | 'danger' = 'info'): void {
  toastSeq += 1;
  const id = toastSeq;
  toasts.value = [...toasts.value, { id, message, tone }];
  window.setTimeout(() => {
    toasts.value = toasts.value.filter((toast) => toast.id !== id);
  }, 6000);
}

async function signOut(): Promise<void> {
  await session.signOut();
  navigate('/');
}

/** The router's screen for the current path, or the module the registry named. */
const modulePermission = computed(() => {
  const current = resolved.value;
  return current.kind === 'module' ? current.permission : null;
});

const bootFailure = computed<FailureEnvelope | null>(() => session.bootFailure.value ?? null);

watch([path, () => session.status.value], async () => {
  await nextTick();
  document.getElementById('main')?.focus();
  const current = resolved.value;
  if (session.status.value !== 'authenticated') {
    document.title =
      session.status.value === 'anonymous' ? `Sign in — ${PRODUCT_NAME}` : `Starting — ${PRODUCT_NAME}`;
    return;
  }
  const title =
    current.kind === 'overview'
      ? 'Overview'
      : current.kind === 'module'
        ? current.label
        : current.kind === 'module-refused'
          ? current.path
          : 'Not found';
  document.title = `${title} — ${PRODUCT_NAME}`;
});

onMounted(() => {
  window.addEventListener('hashchange', onHashChange);
  void session.boot();
});

onBeforeUnmount(() => window.removeEventListener('hashchange', onHashChange));
</script>

<template>
  <div v-if="session.status.value === 'checking'" class="admin-boot">
    <main id="main" class="admin-boot__inner">
      <MgrState
        variant="loading"
        title="Checking your session"
        description="The backoffice shows nothing until the server confirms who is asking."
      />
    </main>
  </div>

  <div v-else-if="session.status.value === 'failed'" class="admin-boot">
    <main id="main" class="admin-boot__inner">
      <MgrState variant="error" :error="bootFailure" @action="session.boot" />
    </main>
  </div>

  <SignInView
    v-else-if="session.status.value === 'anonymous'"
    :session="session"
    :registry="registryForSlots"
  />

  <AdminShell
    v-else-if="session.identity.value"
    :user="session.identity.value"
    :registry="shellRegistry"
    :path="path"
    @sign-out="signOut"
  >
    <OverviewView
      v-if="resolved.kind === 'overview'"
      :user="session.identity.value"
      :registry="session.registry.value"
      :failure="session.registryFailure.value"
      :loading="session.registryLoading.value"
      @retry="session.reloadRegistry"
    />

    <MgrState
      v-else-if="!session.registry.value && session.registryLoading.value"
      variant="loading"
      title="Asking the registry"
      description="Which modules this account may mount."
    />

    <MgrState
      v-else-if="!session.registry.value && session.registryFailure.value"
      :variant="session.registryFailure.value.forbidden ? 'forbidden' : 'error'"
      :permission="session.registryFailure.value.forbidden ? 'modules.registry' : ''"
      :error="session.registryFailure.value.envelope"
      title="The registry did not answer"
    />

    <ModuleView
      v-else-if="activeModule"
      :key="`${activeModule.name}:${path}`"
      :module="activeModule"
      :path="path"
      :permission="modulePermission"
      :transport="props.transport"
      @notify="notify"
      @navigate="navigate"
    />

    <UnknownView v-else :path="path" />
  </AdminShell>

  <ol class="admin-toasts" aria-live="polite">
    <li v-for="toast in toasts" :key="toast.id" class="admin-toast" :class="`admin-toast--${toast.tone}`">
      {{ toast.message }}
    </li>
  </ol>
</template>
