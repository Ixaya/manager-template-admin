<script setup lang="ts">
import { computed } from 'vue';
import { MgrButton } from '@ixaya/manager-ui-vue';
import type { ModuleRegistry, ModuleSlotEntry } from '@ixaya/manager-ui-vue';

import { PRODUCT_NAME } from '../src/config.ts';
import { activeHref, hrefFor, moduleOfPath, OVERVIEW_PATH } from '../src/router.ts';
import type { Profile, RegistryView } from '../src/types.ts';
import TemplateSlot from '../src/components/TemplateSlot.vue';

/**
 * The armazón of the backoffice: header, primary band, secondary band, content
 * and footer — and the six slots the `admin` surface requires.
 *
 * It knows no module and no screen. The navigation it draws is whatever the
 * registry said this account may open; the content is a slot the screens of this
 * template fill. That is why adding a module does not touch this file.
 */
defineOptions({ name: 'AdminShell' });

const props = defineProps<{
  user: Profile;
  registry: RegistryView;
  /** The normalized path being shown, so the current entry can be marked. */
  path: string;
}>();

const emit = defineEmits<{ signOut: [] }>();

/** The nav slots as `MgrModuleSlot` wants them: a plain slot → entries map. */
const slotRegistry = computed<ModuleRegistry>(() => ({ slots: props.registry.slots }));

const current = computed(() => activeHref(props.path, props.registry));

/** "Overview" is the template's own entry, and it goes first in the band. */
const ownEntries = computed<ModuleSlotEntry[]>(() => [
  { id: 'template.overview', label: 'Overview', href: hrefFor(OVERVIEW_PATH), order: -10, module: 'template' },
]);

const moduleName = computed(() => moduleOfPath(props.path, props.registry));
/** The secondary band is what the modules declared for it, for this module only. */
const secondaryEntries = computed<ModuleSlotEntry[]>(() =>
  (props.registry.slots['admin.nav.secondary'] ?? []).filter((entry) => entry.module === moduleName.value),
);
const secondaryRegistry = computed<ModuleRegistry>(() => ({ slots: { 'admin.nav.secondary': secondaryEntries.value } }));

const displayName = computed(() => {
  const name = [props.user.first_name, props.user.last_name].filter((part) => Boolean(part)).join(' ');
  return name !== '' ? name : props.user.username || props.user.email;
});
</script>

<template>
  <div class="admin-frame">
    <a class="admin-skip" href="#main">Skip to content</a>

    <header class="admin-header">
      <div class="admin-header__inner">
        <p class="admin-brand">
          <span class="admin-brand__product" data-host="site.name">{{ PRODUCT_NAME }}</span>
          <span class="admin-brand__surface">Backoffice</span>
        </p>

        <div class="admin-header__slot">
          <TemplateSlot name="admin.shell.header" :registry="slotRegistry" variant="inline" label="Header" />
        </div>

        <div class="admin-account">
          <p class="admin-account__who">
            <span class="admin-account__name" data-host="user.name">{{ displayName }}</span>
            <span class="admin-account__email" data-host="user.email">{{ user.email }}</span>
          </p>
          <TemplateSlot name="admin.user.menu" :registry="slotRegistry" variant="inline" label="Your account" />
          <MgrButton variant="secondary" size="sm" @click="emit('signOut')">Sign out</MgrButton>
        </div>
      </div>
    </header>

    <div class="admin-nav-band">
      <div class="admin-nav-band__inner" data-host="registry.slots">
        <TemplateSlot
          name="admin.nav.primary"
          :registry="slotRegistry"
          variant="nav"
          label="Sections"
          :active="current ?? (path === OVERVIEW_PATH ? hrefFor(OVERVIEW_PATH) : null)"
          :own="ownEntries"
        />
      </div>
    </div>

    <div v-if="secondaryEntries.length > 0" class="admin-nav-band admin-nav-band--secondary">
      <div class="admin-nav-band__inner">
        <TemplateSlot
          name="admin.nav.secondary"
          :registry="secondaryRegistry"
          variant="nav"
          :label="`${moduleName} sections`"
          :active="current"
        />
      </div>
    </div>

    <main id="main" class="admin-main" tabindex="-1">
      <TemplateSlot name="admin.content.top" :registry="slotRegistry" variant="inline" label="Above the content" />
      <slot />
      <TemplateSlot name="admin.content.bottom" :registry="slotRegistry" variant="list" label="Below the content" />
    </main>

    <footer class="admin-footer">
      <div class="admin-footer__inner">
        <p>
          Backoffice — a static template. Every section above is declared by an active module and mounted here at run
          time; none of them is rendered by PHP.
        </p>
      </div>
    </footer>
  </div>
</template>
