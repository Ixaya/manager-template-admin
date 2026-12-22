<script setup lang="ts">
import { computed } from 'vue';
import { MgrBadge, MgrButton, MgrCard, MgrState } from '@ixaya/manager-ui-vue';
import type { RestError } from '@ixaya/manager-ui-vue';

import { frameworkOf, modulesFromInstalled, type InstalledAnswer, type OverviewAnswer } from '../demo-api.ts';

/**
 * The module catalogue: the ten modules this origin has installed and migrated,
 * with the version Composer answered for each one.
 *
 * Read live from `GET /livedemo/api/installed`. This file is the whole list —
 * the shell, the sign-in screen and the sessions screen know nothing about it,
 * so the modules screen of t_5e4ca372 replaces this view and nothing else.
 */
defineOptions({ name: 'PanelModulesView' });

const props = defineProps<{
  installed: InstalledAnswer | null;
  overview: OverviewAnswer | null;
  loading: boolean;
  failure: RestError | null;
}>();

const emits = defineEmits<{ retry: [] }>();

const modules = computed(() => (props.installed === null ? [] : modulesFromInstalled(props.installed)));
const framework = computed(() => (props.installed === null ? null : frameworkOf(props.installed)));

const state = computed<'loading' | 'error' | 'empty' | 'ready'>(() => {
  if (props.loading) return 'loading';
  if (props.failure !== null) return 'error';
  if (props.installed === null) return 'loading';
  return modules.value.length === 0 ? 'empty' : 'ready';
});

const generatedAt = computed(() => props.overview?.generated_at ?? null);
</script>

<template>
  <section class="admin-page" :aria-busy="state === 'loading'">
    <div class="admin-page__header">
      <div>
        <h1 class="admin-page__title">Modules</h1>
        <p class="admin-page__lede">
          Every module this demo origin has installed and migrated. Their tables are in PostgreSQL and their permission
          seams are wired: the next screen shows one of them refusing a request.
        </p>
      </div>
      <MgrButton variant="secondary" size="sm" @click="emits('retry')">Read it again</MgrButton>
    </div>

    <MgrState v-if="state === 'loading'" variant="loading" title="Asking the origin what it has installed" description="One call to the install endpoint." />

    <MgrState
      v-else-if="state === 'error'"
      variant="error"
      :error="props.failure"
      title="The install endpoint did not answer"
      @action="emits('retry')"
    />

    <MgrState
      v-else-if="state === 'empty'"
      variant="empty"
      title="This origin reports no modules"
      description="The endpoint answered with no package of type ixaya-manager-module, which on this demo would mean the migrations did not run."
    />

    <template v-else>
      <ul class="admin-module__meta panel-facts">
        <li><MgrBadge tone="neutral" dot>{{ modules.length }} modules</MgrBadge></li>
        <li v-if="framework"><MgrBadge tone="info">{{ framework.name }} {{ framework.version }}</MgrBadge></li>
        <li v-if="installed"><MgrBadge tone="neutral">PHP {{ installed.php_version }}</MgrBadge></li>
        <li v-if="generatedAt"><MgrBadge tone="neutral">read {{ generatedAt }}</MgrBadge></li>
        <li><MgrBadge tone="neutral">GET /livedemo/api/installed</MgrBadge></li>
      </ul>

      <h2 class="admin-page__section">Installed and migrated</h2>
      <div class="admin-grid">
        <MgrCard v-for="module in modules" :key="module.packageName" :title="module.name" :subtitle="module.packageName">
          <ul class="admin-module__meta">
            <li><MgrBadge tone="success" dot>version {{ module.version }}</MgrBadge></li>
            <li><MgrBadge tone="neutral">migrations run</MgrBadge></li>
          </ul>
        </MgrCard>
      </div>
    </template>
  </section>
</template>
