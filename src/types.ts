import type { ModuleSlotEntry, RestError } from '@ixaya/manager-ui-vue';

/**
 * The vocabulary of this template, in one place.
 *
 * The shapes come from the two contracts it consumes, not from this file:
 * `GET /modules/api/registry` (`schema: 1`, t_429b6899) for the modules, and
 * `framework/docs/design/05-rest-error-contract` for the envelope.
 */

/** The REST envelope a failed request carries. `status` is binary since 2026-07-29. */
export interface FailureEnvelope extends RestError {
  status: 0;
  message: string;
}

/** One route a module publishes. `permission` is null when it is open to any session. */
export interface ModuleRoute {
  path: string;
  label: string;
  permission: string | null;
}

/**
 * The `frontend` block of a module, as the registry hands it over: the bundle,
 * where it may be mounted, and which of its routes the caller may open.
 *
 * The registry deliberately carries nothing else — no tables, no configuration,
 * no secrets — so the template cannot render a manifest it was not given.
 */
export interface ModuleFrontend {
  package: string | null;
  version: string | null;
  entry: string;
  integrity: string;
  surfaces: string[];
  routes: ModuleRoute[];
  slots: string[];
}

export interface RegistryModule {
  name: string;
  version: string | null;
  contract: number | null;
  frontend: ModuleFrontend;
}

/** What `GET /modules/api/registry` answers under `response`. */
export interface RegistryPayload {
  schema: number;
  modules: RegistryModule[];
}

/** The identity the login endpoint returns; the fields the sample ships. */
export interface Profile {
  id: number;
  email: string;
  username?: string;
  first_name?: string | null;
  last_name?: string | null;
  company?: string | null;
}

export interface SignInResult {
  profile: Profile;
  apiKey: string;
}

/** A list response: rows under the endpoint's own key, with `total` and `filtered`. */
export interface ManagerListResponse<Row = Record<string, unknown>> {
  data: Row[];
  total: number;
  filtered?: number;
}

/** The registry reduced to what the shell and the router need. */
export interface RegistryView {
  modules: RegistryModule[];
  /** `admin.nav.primary`, `admin.content.top`… → what the modules put there. */
  slots: Record<string, ModuleSlotEntry[]>;
  /** Every route the caller may open, in registry order. */
  routes: (ModuleRoute & { module: string })[];
}

/** What a module bundle may render through the host, and nothing else. */
export type HostState =
  | { variant: 'loading'; title?: string; description?: string }
  | { variant: 'empty'; title?: string; description?: string }
  | { variant: 'error'; title?: string; description?: string; error?: FailureEnvelope | null }
  | { variant: 'forbidden'; title?: string; description?: string; permission?: string }
  | null;
