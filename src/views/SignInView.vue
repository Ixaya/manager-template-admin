<script setup lang="ts">
import { ref } from 'vue';
import { MgrLoginForm } from '@ixaya/manager-ui-vue';
import type { ModuleRegistry, RestError } from '@ixaya/manager-ui-vue';

import { ApiError } from '../api.ts';
import type { Session } from '../session.ts';
import TemplateSlot from '../components/TemplateSlot.vue';

/**
 * The way in.
 *
 * The form is `MgrLoginForm` from the design system: it collects the credentials,
 * emits them, and keeps none. This screen maps the email it collects onto the
 * `username` the endpoint reads, posts it through the session, and renders
 * whatever the server answered — a 401 with a sentence is a sentence, not a red
 * banner that says "something went wrong".
 *
 * The `admin.login.aside` slot is mounted here rather than in the shell: the
 * shell only exists once there is a session, and a module that wants to say
 * something on the sign-in screen has nowhere else to put it.
 */
defineOptions({ name: 'SignInView' });

const props = defineProps<{
  session: Session;
  /** The registry, when a session expired under an open page and it is still in memory. */
  registry: ModuleRegistry | null;
}>();

const loading = ref(false);
const error = ref<RestError | null>(null);

async function submit(credentials: { email: string; password: string }): Promise<void> {
  loading.value = true;
  error.value = null;
  try {
    await props.session.signIn({ username: credentials.email, password: credentials.password });
  } catch (problem) {
    error.value = problem instanceof ApiError ? problem.envelope : { status: 0, message: 'The sign-in could not be completed.' };
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div class="admin-signin">
    <div class="admin-signin__aside">
      <TemplateSlot
        name="admin.login.aside"
        :registry="registry ?? { slots: {} }"
        variant="inline"
        label="Sign-in notice"
      />
      <h1 class="admin-signin__title">Manager backoffice</h1>
      <p class="admin-signin__lede">
        This interface is a static template: it holds no data of its own. When you sign in it asks the API which
        modules your account may open, and mounts exactly those.
      </p>
      <p class="admin-signin__lede">
        Every section you will see was declared by a module. A section your account may not open is not hidden on this
        screen — it is not in the answer at all.
      </p>
    </div>

    <div class="admin-signin__form">
      <MgrLoginForm
        title="Sign in"
        submit-label="Sign in"
        :loading="loading"
        :error="error"
        @submit="submit"
      />
    </div>
  </div>
</template>
