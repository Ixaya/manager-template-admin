<script setup lang="ts">
import { MgrState } from '@ixaya/manager-ui-vue';

import { OVERVIEW_PATH, hrefFor } from '../router.ts';

/**
 * A path no active module claims.
 *
 * The template says so plainly instead of guessing: the modules it may mount are
 * exactly the ones the registry named, so an address outside them is not a screen
 * that failed to load. The link back is the only offer — inventing a "maybe it
 * moved" is how a backoffice teaches people to distrust its own navigation.
 */
defineOptions({ name: 'UnknownView' });

defineProps<{ path: string }>();
</script>

<template>
  <section class="admin-page">
    <div class="admin-page__header">
      <div>
        <h1 class="admin-page__title">This page does not exist</h1>
        <p class="admin-page__lede">
          No active module claims <span class="admin-code">{{ path }}</span> for your account. A module that is disabled,
          or one whose sections are closed to you, is not in the answer this template received — so this address cannot
          be mounted here.
        </p>
      </div>
    </div>

    <MgrState
      variant="empty"
      title="Nothing is mounted at this address"
      description="If a colleague sent you this link, ask them for access to the module that publishes it, then reload the registry."
      :show-action="false"
    />

    <p class="admin-note"><a :href="hrefFor(OVERVIEW_PATH)">Back to the overview</a></p>
  </section>
</template>
