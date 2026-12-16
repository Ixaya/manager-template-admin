<script setup lang="ts">
import { computed } from 'vue';
import { MgrModuleSlot } from '@ixaya/manager-ui-vue';
import type { ModuleRegistry, ModuleSlotEntry } from '@ixaya/manager-ui-vue';

/**
 * The mounting API of the template: `<TemplateSlot name="admin.nav.primary" />`.
 *
 * The registry arrives as a prop; the template is given the answer and never
 * reads a store of its own. Two renderings, and the difference is not cosmetic:
 *
 *  - a `nav` slot is drawn here, because the template must mark which entry is
 *    the page being read (`aria-current="page"`) and `MgrModuleSlot` has no way
 *    to say it. The template's own entries (`own`) come first: "Overview" is the
 *    template's, not a module's;
 *  - a content slot is handed to `MgrModuleSlot`, and nothing is drawn when
 *    nothing is mounted: an empty box above the content reads as a broken page,
 *    not as an empty one.
 */
defineOptions({ name: 'TemplateSlot' });

const props = withDefaults(
  defineProps<{
    name: string;
    registry: ModuleRegistry;
    variant?: 'nav' | 'list' | 'inline';
    /** Names the navigation landmark. Give each nav slot on a page its own. */
    label?: string;
    /** The href to mark as the current page. */
    active?: string | null;
    /** Entries the template contributes itself, drawn before the modules'. */
    own?: ModuleSlotEntry[];
  }>(),
  { variant: 'nav', label: '', active: null, own: () => [] },
);

const DEFAULT_ORDER = 1000;

const entries = computed<ModuleSlotEntry[]>(() =>
  [...props.own, ...(props.registry?.slots?.[props.name] ?? [])].sort((left, right) => {
    const order = (left.order ?? DEFAULT_ORDER) - (right.order ?? DEFAULT_ORDER);
    return order !== 0 ? order : left.label.localeCompare(right.label);
  }),
);

/** Only what a module contributed is credited; the template's own entries are not. */
function source(module: string): string {
  return module === 'template' ? '' : module;
}
</script>

<template>
  <nav v-if="variant === 'nav'" class="admin-nav" :aria-label="label || name">
    <ul class="admin-nav__list">
      <li v-for="entry in entries" :key="`${entry.module}:${entry.id}`" class="admin-nav__item">
        <a
          v-if="entry.href && !entry.disabled"
          class="admin-nav__link"
          :href="entry.href"
          :aria-current="entry.href === active ? 'page' : undefined"
          :title="source(entry.module) ? `Contributed by the ${entry.module} module` : undefined"
        >
          {{ entry.label }}
          <span v-if="entry.badge !== undefined" class="admin-nav__badge">{{ entry.badge }}</span>
        </a>
        <span v-else class="admin-nav__link admin-nav__link--disabled" aria-disabled="true">{{ entry.label }}</span>
      </li>
    </ul>
  </nav>

  <MgrModuleSlot
    v-else-if="entries.length > 0"
    :slot="name"
    :registry="{ slots: { [name]: entries } }"
    :variant="variant"
    :label="label"
  />
</template>
