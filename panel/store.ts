/**
 * The state of the demo panel: who is signed in, and the answers the origin gave.
 *
 * It implements the template's own `Session` interface so the sign-in screen is
 * the product's (`src/views/SignInView.vue`, `MgrLoginForm`) and not a copy of
 * it. What differs is where the answer comes from: the demo install publishes no
 * `GET /modules/api/registry`, so `registry` stays `null` and the module list is
 * read from `/livedemo/api/installed` — the endpoint that does exist.
 *
 * The API key never reaches this file: it lives inside the transport's closure
 * (`src/api.ts`), exactly as in the product build.
 */
import { ref, shallowRef } from 'vue';
import type { Ref } from 'vue';

import { ApiError, type Credentials, type Transport } from '../src/api.ts';
import type { RegistryFailure, Session, SessionStatus } from '../src/session.ts';
import type { FailureEnvelope, Profile, RegistryView } from '../src/types.ts';
import { INSTALLED, OVERVIEW, type InstalledAnswer, type OverviewAnswer } from './demo-api.ts';

/** What one call to a permissioned endpoint answered. */
export type ProbeOutcome =
  | { kind: 'allowed'; path: string; status: number; payload: unknown }
  | { kind: 'denied'; path: string; status: number; envelope: FailureEnvelope }
  | { kind: 'error'; path: string; status: number; envelope: FailureEnvelope };

export interface DemoStore extends Session {
  installed: Ref<InstalledAnswer | null>;
  overview: Ref<OverviewAnswer | null>;
  loading: Ref<boolean>;
  failure: Ref<FailureEnvelope | null>;
  /** Re-reads the two answers of this origin. */
  reload(): Promise<void>;
  /** Calls an endpoint with this session's key and reports what it answered. */
  probe(path: string): Promise<ProbeOutcome>;
}

function asEnvelope(error: unknown): FailureEnvelope {
  if (error instanceof ApiError) return error.envelope as FailureEnvelope;
  return { status: 0, message: error instanceof Error ? error.message : 'The request failed.' };
}

export function createDemoStore(transport: Transport): DemoStore {
  const status = ref<SessionStatus>('checking');
  const identity = shallowRef<Profile | null>(null);
  const registry = shallowRef<RegistryView | null>(null);
  const registryFailure = shallowRef<RegistryFailure | null>(null);
  const registryLoading = ref(false);
  const bootFailure = shallowRef<FailureEnvelope | null>(null);

  const installed = shallowRef<InstalledAnswer | null>(null);
  const overview = shallowRef<OverviewAnswer | null>(null);
  const loading = ref(false);
  const failure = shallowRef<FailureEnvelope | null>(null);

  async function reload(): Promise<void> {
    loading.value = true;
    registryLoading.value = true;
    failure.value = null;
    registryFailure.value = null;
    try {
      const [installedAnswer, overviewAnswer] = await Promise.all([
        transport.request<InstalledAnswer>(INSTALLED),
        transport.request<OverviewAnswer>(OVERVIEW),
      ]);
      installed.value = installedAnswer;
      overview.value = overviewAnswer;
    } catch (error) {
      installed.value = null;
      overview.value = null;
      const envelope = asEnvelope(error);
      failure.value = envelope;
      registryFailure.value = {
        forbidden: envelope.httpStatus === 401 || envelope.httpStatus === 403,
        envelope,
      };
      if (error instanceof ApiError && error.isUnauthenticated) {
        identity.value = null;
        status.value = 'anonymous';
      }
    } finally {
      loading.value = false;
      registryLoading.value = false;
    }
  }

  function clear(): void {
    identity.value = null;
    registry.value = null;
    registryFailure.value = null;
    installed.value = null;
    overview.value = null;
    failure.value = null;
    status.value = 'anonymous';
  }

  return {
    status,
    identity,
    registry,
    registryFailure,
    registryLoading,
    bootFailure,
    installed,
    overview,
    loading,
    failure,
    reload,

    async boot(): Promise<void> {
      status.value = 'checking';
      bootFailure.value = null;
      /* The key of this tab lives in memory only, so a fresh page has none: it
         is the sign-in screen, and nothing else is claimed. */
      if (!transport.hasKey()) {
        status.value = 'anonymous';
        return;
      }
      try {
        identity.value = await transport.profile();
        status.value = 'authenticated';
        await reload();
      } catch (error) {
        const envelope = asEnvelope(error);
        if (error instanceof ApiError && error.isUnauthenticated) {
          status.value = 'anonymous';
          return;
        }
        status.value = 'failed';
        bootFailure.value = envelope;
      }
    },

    /** Throws the server's envelope, which is the sentence the form renders. */
    async signIn(credentials: Credentials): Promise<void> {
      const { profile } = await transport.signIn(credentials);
      identity.value = profile as Profile;
      status.value = 'authenticated';
      await reload();
    },

    async signOut(): Promise<void> {
      await transport.signOut();
      clear();
    },

    expire(): void {
      clear();
    },

    reloadRegistry: reload,

    async probe(path: string): Promise<ProbeOutcome> {
      try {
        const payload = await transport.request<unknown>(path);
        return { kind: 'allowed', path, status: 200, payload };
      } catch (error) {
        const envelope = asEnvelope(error);
        const httpStatus = typeof envelope.httpStatus === 'number' ? envelope.httpStatus : 0;
        const denied = httpStatus === 401 || httpStatus === 403;
        return { kind: denied ? 'denied' : 'error', path, status: httpStatus, envelope };
      }
    },
  };
}
