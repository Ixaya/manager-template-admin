<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { MgrBadge, MgrButton, MgrCard, MgrState } from '@ixaya/manager-ui-vue';

import { PROBES, type ProbeSpec } from '../demo-api.ts';
import type { DemoStore, ProbeOutcome } from '../store.ts';

/**
 * What the server says about this account, printed as it says it.
 *
 * The rule the panel is built on: a control the account may not use is still on
 * the screen, and pressing it shows the refusal the server wrote. Hiding a
 * button is not an access control — the seam is, and the seam is the only thing
 * that can be shown to a visitor.
 *
 * With `demo.admin` the three calls answer 200. With `demo.viewer` the write
 * probe answers `401 User not authorized` and the admin dashboard `401 User
 * level not authorized`; both are rendered as denials, with the message the
 * origin sent.
 */
defineOptions({ name: 'PanelRbacView' });

const props = defineProps<{ store: DemoStore }>();

/** One card of the screen, already decided: the template does no narrowing. */
interface Row {
  spec: ProbeSpec;
  outcome: ProbeOutcome | null;
  busy: boolean;
  badge: string;
  tone: 'neutral' | 'success' | 'danger' | 'warning';
  denied: boolean;
  message: string;
  users: number | null;
}

const outcomes = ref<Record<string, ProbeOutcome | null>>({ read: null, write: null, dashboard: null });
const busy = ref<Record<string, boolean>>({ read: false, write: false, dashboard: false });

function usersOf(outcome: ProbeOutcome | null): number | null {
  if (outcome === null || outcome.kind !== 'allowed') return null;
  const payload = outcome.payload as { users_count?: unknown } | null;
  return typeof payload?.users_count === 'number' ? payload.users_count : null;
}

const rows = computed<Row[]>(() =>
  PROBES.map((spec) => {
    const outcome = outcomes.value[spec.id] ?? null;
    const allowed = outcome !== null && outcome.kind === 'allowed';
    const denied = outcome !== null && outcome.kind === 'denied';
    return {
      spec,
      outcome,
      busy: busy.value[spec.id] === true,
      badge:
        outcome === null
          ? 'not called yet'
          : allowed
            ? `HTTP ${outcome.status} · allowed`
            : `HTTP ${outcome.status} · ${outcome.kind}`,
      tone: outcome === null ? 'neutral' : allowed ? 'success' : denied ? 'danger' : 'warning',
      denied,
      message:
        outcome === null
          ? 'Waiting for the answer…'
          : allowed
            ? 'The seam let this account through.'
            : outcome.envelope.message,
      users: usersOf(outcome),
    };
  }),
);

const deniedCount = computed(() => rows.value.filter((row) => row.denied).length);

async function run(spec: ProbeSpec): Promise<void> {
  busy.value = { ...busy.value, [spec.id]: true };
  try {
    outcomes.value = { ...outcomes.value, [spec.id]: await props.store.probe(spec.path) };
  } finally {
    busy.value = { ...busy.value, [spec.id]: false };
  }
}

async function runAll(): Promise<void> {
  for (const spec of PROBES) await run(spec);
}

onMounted(runAll);
</script>

<template>
  <section class="admin-page">
    <div class="admin-page__header">
      <div>
        <h1 class="admin-page__title">Access &amp; RBAC</h1>
        <p class="admin-page__lede">
          Three permissioned endpoints of this origin, called with the key of the account signed in above. The panel
          never hides a control it may not use: it calls, and shows the answer — the envelope, the HTTP status and the
          permission the seam names.
        </p>
      </div>
      <MgrButton variant="secondary" size="sm" @click="runAll">Call all three again</MgrButton>
    </div>

    <ul class="admin-module__meta panel-facts">
      <li><MgrBadge tone="neutral" dot>{{ rows.length }} calls</MgrBadge></li>
      <li><MgrBadge :tone="deniedCount > 0 ? 'danger' : 'success'" dot>{{ deniedCount }} refused</MgrBadge></li>
      <li><MgrBadge tone="info">sign in as demo.viewer to see the seam refuse</MgrBadge></li>
    </ul>

    <div class="admin-grid">
      <MgrCard v-for="row in rows" :key="row.spec.id" :title="row.spec.label" :subtitle="row.spec.path">
        <ul class="admin-module__meta">
          <li><MgrBadge :tone="row.tone" dot>{{ row.badge }}</MgrBadge></li>
          <li><MgrBadge tone="neutral">permission {{ row.spec.permission }}</MgrBadge></li>
        </ul>

        <p v-if="row.outcome === null" class="admin-note"><em>{{ row.message }}</em></p>

        <template v-else-if="row.outcome.kind === 'allowed'">
          <p class="admin-note">{{ row.message }}</p>
          <p v-if="row.users !== null" class="admin-note">
            The dashboard answered <strong>{{ row.users }}</strong> active users.
          </p>
        </template>

        <MgrState
          v-else
          dense
          show-action
          :variant="row.denied ? 'forbidden' : 'error'"
          :permission="row.spec.permission"
          :error="row.outcome.envelope"
          :title="row.denied ? 'The server refused this call' : 'The call did not reach the server'"
          :description="row.message"
          action-label="Call again"
          @action="run(row.spec)"
        />

        <MgrButton variant="ghost" size="sm" :loading="row.busy" class="panel-probe__retry" @click="run(row.spec)">
          Call {{ row.spec.path }}
        </MgrButton>
      </MgrCard>
    </div>
  </section>
</template>
