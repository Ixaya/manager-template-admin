import { ref, shallowRef } from 'vue';
import type { Ref } from 'vue';

import { ApiError, type Credentials, type Transport } from './api.ts';
import { SchemaError, buildRegistryView } from './registry.ts';
import type { FailureEnvelope, Profile, RegistryView } from './types.ts';

/**
 * The session, as a state machine: checking → anonymous | authenticated, and back
 * to anonymous when the server says the key is gone.
 *
 * The key itself is not here. It lives in the transport's closure, so this
 * object — which the shell, the templates and every screen read — cannot leak it
 * even by accident.
 *
 * The registry is loaded right after the identity, and its failure is kept
 * separate from the boot failure: a 403 on the registry is not "the backoffice
 * could not start", it is "this account may not see any module", which is a
 * screen of its own.
 */

export type SessionStatus = 'checking' | 'anonymous' | 'authenticated' | 'failed';

/** Why the registry did not produce a view, when it did not. */
export interface RegistryFailure {
  forbidden: boolean;
  envelope: FailureEnvelope;
}

export interface Session {
  status: Ref<SessionStatus>;
  identity: Ref<Profile | null>;
  registry: Ref<RegistryView | null>;
  registryFailure: Ref<RegistryFailure | null>;
  registryLoading: Ref<boolean>;
  bootFailure: Ref<FailureEnvelope | null>;
  boot(): Promise<void>;
  signIn(credentials: Credentials): Promise<void>;
  signOut(): Promise<void>;
  expire(): void;
  reloadRegistry(): Promise<void>;
}

function asEnvelope(error: unknown): FailureEnvelope {
  if (error instanceof ApiError) return error.envelope as FailureEnvelope;
  return { status: 0, message: error instanceof Error ? error.message : 'The request failed.' };
}

/** Turns whatever the registry call threw into the sentence the screen shows. */
function registryFailureOf(error: unknown): RegistryFailure {
  const forbidden = error instanceof ApiError && error.isForbidden;
  const envelope = asEnvelope(error);
  if (error instanceof SchemaError) return { forbidden: false, envelope: { status: 0, message: error.message } };
  return { forbidden, envelope };
}

export function createSession(transport: Transport): Session {
  const status = ref<SessionStatus>('checking');
  const identity = shallowRef<Profile | null>(null);
  const registry = shallowRef<RegistryView | null>(null);
  const registryFailure = shallowRef<RegistryFailure | null>(null);
  const registryLoading = ref(false);
  const bootFailure = shallowRef<FailureEnvelope | null>(null);

  async function loadRegistry(): Promise<void> {
    registryLoading.value = true;
    registryFailure.value = null;
    try {
      const payload = await transport.registry();
      registry.value = buildRegistryView(payload);
    } catch (error) {
      registry.value = null;
      registryFailure.value = registryFailureOf(error);
      if (error instanceof ApiError && error.isUnauthenticated) status.value = 'anonymous';
    } finally {
      registryLoading.value = false;
    }
  }

  return {
    status,
    identity,
    registry,
    registryFailure,
    registryLoading,
    bootFailure,

    /** Who is asking: the profile first, so the shell can draw a name before the modules answer. */
    async boot(): Promise<void> {
      status.value = 'checking';
      bootFailure.value = null;

      if (!transport.hasKey()) {
        status.value = 'anonymous';
        return;
      }

      try {
        identity.value = await transport.profile();
      } catch (error) {
        /* 401: this tab holds no session the server recognises. Anything else is
           a backoffice that could not start, and says so with the server's words. */
        if (error instanceof ApiError && error.isUnauthenticated) {
          status.value = 'anonymous';
          return;
        }
        registryFailure.value = null;
        status.value = 'failed';
        identity.value = null;
        bootFailure.value = asEnvelope(error);
        return;
      }

      status.value = 'authenticated';
      await loadRegistry();
    },

    /** Throws the envelope so the sign-in form can render the server's sentence. */
    async signIn(credentials: Credentials): Promise<void> {
      const { profile } = await transport.signIn(credentials);
      identity.value = { ...profile, id: profile.id } as Profile;
      status.value = 'authenticated';
      await loadRegistry();
    },

    async signOut(): Promise<void> {
      await transport.signOut();
      identity.value = null;
      registry.value = null;
      registryFailure.value = null;
      status.value = 'anonymous';
    },

    expire(): void {
      identity.value = null;
      registry.value = null;
      registryFailure.value = null;
      status.value = 'anonymous';
    },

    reloadRegistry: loadRegistry,
  };
}
