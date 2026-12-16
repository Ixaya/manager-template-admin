<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { MgrState } from '@ixaya/manager-ui-vue';
import type { RestError } from '@ixaya/manager-ui-vue';

import type { Transport } from '../api.ts';
import { BundleError, createModuleHost, mountModuleBundle } from '../host.ts';
import type { HostState, RegistryModule } from '../types.ts';

/**
 * One module, mounted at its own route.
 *
 * The template does three things here and nothing else: it downloads the bundle
 * the registry named, proves it is the bytes the registry authorized, and hands
 * it a closed API. The screen inside the bundle is the module's business.
 *
 * What the host keeps is the *outside* of that screen: a bundle that is still
 * downloading, a bundle that was refused (integrity, network, contract), and the
 * state a module asks for when its own request is refused. The module cannot
 * draw a forbidden page for itself and call it done — it asks the host, which
 * renders the design system's state with the sentence the server wrote.
 */
defineOptions({ name: 'ModuleView' });

const props = defineProps<{
  module: RegistryModule;
  path: string;
  /** The permission the registry declared for this route, when it declared one. */
  permission: string | null;
  transport: Transport;
}>();

const emit = defineEmits<{
  notify: [message: string, tone?: 'info' | 'success' | 'warning' | 'danger'];
  navigate: [path: string];
}>();

const container = ref<HTMLElement | null>(null);
const hostState = shallowRef<HostState>(null);
const refusal = shallowRef<RestError | null>(null);
const mounting = ref(true);
const moduleName = ref('');

let teardown: (() => void) | null = null;
let generation = 0;

function toEnvelope(error: BundleError): RestError {
  return { status: 0, message: error.message };
}

async function mount(): Promise<void> {
  if (container.value === null) return;

  generation += 1;
  const mine = generation;

  teardown?.();
  teardown = null;
  refusal.value = null;
  hostState.value = null;
  mounting.value = true;
  moduleName.value = props.module.name;
  container.value.replaceChildren();

  const host = createModuleHost({
    module: props.module.name,
    route: props.path,
    transport: props.transport,
    notify: (message, tone) => emit('notify', message, tone),
    navigate: (path) => emit('navigate', path),
    state: (next) => {
      if (mine === generation) hostState.value = next;
    },
  });

  try {
    const mounted = await mountModuleBundle({ module: props.module, element: container.value, host });
    if (mine !== generation) {
      /* A second navigation happened while the bytes were in flight: the newer
         mount owns the region, so this one is undone instead of stacking. */
      mounted.unmount();
      return;
    }
    teardown = mounted.unmount;
  } catch (error) {
    if (mine !== generation) return;
    refusal.value = toEnvelope(
      error instanceof BundleError
        ? error
        : new BundleError('mount-failed', 'The module could not be mounted.'),
    );
  } finally {
    if (mine === generation) mounting.value = false;
  }
}

onMounted(() => {
  void mount();
});

watch(
  () => [props.module.name, props.path],
  () => {
    void mount();
  },
);

onBeforeUnmount(() => {
  generation += 1;
  teardown?.();
  teardown = null;
});
</script>

<template>
  <section class="admin-page" :aria-busy="mounting">
    <div class="admin-page__header">
      <div>
        <h1 class="admin-page__title">{{ module.frontend.routes.find((route) => route.path === path)?.label ?? module.name }}</h1>
        <p class="admin-page__lede">
          Mounted from <span class="admin-code">{{ module.frontend.entry }}</span>, outside this template's bundle. The
          interface below belongs to the {{ module.name }} module.
        </p>
      </div>
    </div>

    <MgrState
      v-if="refusal"
      variant="error"
      title="The module was not loaded"
      :description="refusal.message"
      :error="refusal"
      :show-action="false"
    />

    <MgrState
      v-else-if="mounting && hostState === null"
      variant="loading"
      :title="`Loading the ${module.name} interface`"
      description="Downloading the bundle the registry declared, and checking its integrity before running it."
    />

    <MgrState
      v-else-if="hostState?.variant === 'forbidden'"
      variant="forbidden"
      :title="hostState.title"
      :description="hostState.description"
      :permission="hostState.permission ?? permission ?? ''"
    />

    <MgrState
      v-else-if="hostState?.variant === 'error'"
      variant="error"
      :title="hostState.title"
      :error="hostState.error ?? null"
      :description="hostState.description"
    />

    <MgrState
      v-else-if="hostState?.variant === 'empty'"
      variant="empty"
      :title="hostState.title"
      :description="hostState.description"
    />

    <MgrState
      v-else-if="hostState?.variant === 'loading'"
      variant="loading"
      :title="hostState.title"
      :description="hostState.description"
    />

    <!-- The region the bundle draws in. It stays in the document (hidden, never
         destroyed) so a state the module asks for does not tear down its own
         element under its feet. -->
    <div ref="container" class="admin-module-mount" :hidden="hostState !== null || refusal !== null" />
  </section>
</template>
