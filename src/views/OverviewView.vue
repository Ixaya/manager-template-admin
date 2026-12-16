<script setup lang="ts">
import { computed } from 'vue';
import { MgrBadge, MgrButton, MgrCard, MgrState } from '@ixaya/manager-ui-vue';
import type { RestError } from '@ixaya/manager-ui-vue';

import { hrefFor } from '../router.ts';
import type { RegistryFailure } from '../session.ts';
import type { Profile, RegistryView } from '../types.ts';

/**
 * The screen the template owns: what this account has, and what it does not.
 *
 * It is the honest first screen of a decoupled backoffice. There is no dashboard
 * to build here — the modules bring their own — so the template shows the answer
 * it was given: the modules that are active, the routes each one opened for this
 * person, and the bundle each one declared. When the answer is empty, that is
 * the information, and the screen says it.
 *
 * The four states are here in full: loading, error, forbidden and empty.
 */
defineOptions({ name: 'OverviewView' });

const props = defineProps<{
  user: Profile;
  registry: RegistryView | null;
  failure: RegistryFailure | null;
  loading: boolean;
}>();

const emits = defineEmits<{ retry: [] }>();

const state = computed<'loading' | 'error' | 'forbidden' | 'empty' | 'ready'>(() => {
  if (props.loading) return 'loading';
  if (props.failure !== null) return props.failure.forbidden ? 'forbidden' : 'error';
  if (props.registry === null) return 'loading';
  return props.registry.modules.length === 0 ? 'empty' : 'ready';
});

const envelope = computed<RestError | null>(() => props.failure?.envelope ?? null);

/** `sha384-abc…` is unreadable whole; the algorithm and the first block are enough. */
function digestShort(integrity: string): string {
  const [algorithm = '', value = ''] = integrity.split('-');
  return `${algorithm}-${value.slice(0, 12)}…`;
}

const greeting = computed(() => {
  const first = props.user.first_name;
  return first !== undefined && first !== null && first !== '' ? `Signed in as ${first}` : 'Signed in';
});
</script>

<template>
  <section class="admin-page" :aria-busy="state === 'loading'">
    <div class="admin-page__header">
      <div>
        <h1 class="admin-page__title" data-host="page.title">Overview</h1>
        <p class="admin-page__lede">
          {{ greeting }}. This screen lists what the modules registry answered for this account: the sections that are
          open, and the ones that are not, because a route your account may not open is not in the answer at all.
        </p>
      </div>
      <MgrButton variant="secondary" size="sm" @click="emits('retry')">Reload the registry</MgrButton>
    </div>

    <MgrState v-if="state === 'loading'" variant="loading" title="Asking the registry" description="Which modules this account may mount." />

    <MgrState
      v-else-if="state === 'forbidden'"
      variant="forbidden"
      permission="modules.registry"
      title="The module registry refused this account"
      :description="envelope?.message"
    />

    <MgrState v-else-if="state === 'error'" variant="error" :error="envelope" @action="emits('retry')" />

    <MgrState
      v-else-if="state === 'empty'"
      variant="empty"
      title="No modules are active for this account"
      description="The registry answered with an empty list: no module is enabled, or none of their routes are open to you. An administrator enables a module, and its sections appear here without touching this template."
    />

    <div v-else-if="registry" class="admin-grid" data-host="registry.modules">
      <h2 class="admin-page__section">Modules active for this account</h2>
      <MgrCard
        v-for="module in registry.modules"
        :key="module.name"
        :title="module.name"
        :subtitle="module.frontend.package ?? module.name"
      >
        <ul class="admin-module__meta">
          <li><MgrBadge tone="neutral">contract {{ module.contract ?? '—' }}</MgrBadge></li>
          <li><MgrBadge tone="neutral">version {{ module.version ?? module.frontend.version ?? 'inherited' }}</MgrBadge></li>
          <li><MgrBadge tone="info">surfaces {{ module.frontend.surfaces.join(', ') }}</MgrBadge></li>
        </ul>

        <ul class="admin-module__routes">
          <li v-for="route in module.frontend.routes" :key="route.path">
            <a :href="hrefFor(route.path)">{{ route.label }}</a>
            <span class="admin-code"> — {{ route.path }}</span>
            <span v-if="route.permission" class="admin-code"> · {{ route.permission }}</span>
          </li>
        </ul>

        <p class="admin-note">
          Bundle <span class="admin-code">{{ module.frontend.entry }}</span><br />
          Integrity <span class="admin-code">{{ digestShort(module.frontend.integrity) }}</span>
        </p>
      </MgrCard>
    </div>
  </section>
</template>
