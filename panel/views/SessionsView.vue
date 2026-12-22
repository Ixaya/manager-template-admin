<script setup lang="ts">
import { computed } from 'vue';
import { MgrBadge, MgrButton, MgrCard, MgrSessionList, MgrState } from '@ixaya/manager-ui-vue';
import type { RestError } from '@ixaya/manager-ui-vue';

import { sessionsOf, type OverviewAnswer } from '../demo-api.ts';

/**
 * The devices the demo seed has open, read from `GET /livedemo/api/overview`.
 *
 * `MgrSessionList` is the design system's session list, so the screen a visitor
 * sees is the one the product ships. Revocation is off (`canRevoke: false`):
 * this origin publishes no revoke route for the demo, and a button that cannot
 * keep its promise is worse than no button.
 */
defineOptions({ name: 'PanelSessionsView' });

const props = defineProps<{
  overview: OverviewAnswer | null;
  loading: boolean;
  failure: RestError | null;
}>();

const emits = defineEmits<{ retry: [] }>();

const sessions = computed(() => (props.overview === null ? [] : sessionsOf(props.overview.sessions)));

const state = computed<'loading' | 'error' | 'empty' | 'ready'>(() => {
  if (props.loading) return 'loading';
  if (props.failure !== null) return 'error';
  if (props.overview === null) return 'loading';
  return sessions.value.length === 0 ? 'empty' : 'ready';
});

const authMethods = computed(() => {
  const rows = props.overview?.sessions ?? [];
  return [...new Set(rows.map((row) => row.auth_method))].join(', ');
});
</script>

<template>
  <section class="admin-page" :aria-busy="state === 'loading'">
    <div class="admin-page__header">
      <div>
        <h1 class="admin-page__title">Sessions</h1>
        <p class="admin-page__lede">
          One row per device the demo seed has open, read with the key of the account signed in above. The rows are the
          origin's, not the panel's.
        </p>
      </div>
      <MgrButton variant="secondary" size="sm" @click="emits('retry')">Read it again</MgrButton>
    </div>

    <ul v-if="state === 'ready'" class="admin-module__meta panel-facts">
      <li><MgrBadge tone="neutral" dot>{{ sessions.length }} devices</MgrBadge></li>
      <li><MgrBadge tone="neutral">GET /livedemo/api/overview</MgrBadge></li>
    </ul>

    <MgrCard v-if="state === 'ready'" title="Devices" :subtitle="`${sessions.length} open · opened with ${authMethods}`" padding="none">
      <MgrSessionList :sessions="sessions" :can-revoke="false" state="ready" locale="en-GB" />
    </MgrCard>

    <MgrState
      v-else-if="state === 'loading'"
      variant="loading"
      title="Asking the origin for its sessions"
      description="One call to the demo overview endpoint."
    />

    <MgrState
      v-else-if="state === 'error'"
      variant="error"
      :error="props.failure"
      title="The overview endpoint did not answer"
      @action="emits('retry')"
    />

    <MgrState
      v-else
      variant="empty"
      title="No device is open"
      description="The overview answered with an empty session list: nobody is signed in on this demo database."
    />

    <p class="admin-note">
      <MgrBadge tone="neutral" dot>the demo database is reseeded every hour</MgrBadge>
      <span>
        — everything a visitor creates here is gone at the next reset, and no data of any client is ever in it.
      </span>
    </p>
  </section>
</template>
