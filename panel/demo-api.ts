/**
 * The shape of the answers the living demo gives, and the paths that give them.
 *
 * Every path here answers on `https://manager-demo.ixaya.org` today; nothing in
 * this file is a guess. The panel talks to the same origin that serves it, so
 * there is no CORS, no second host and no proxy.
 *
 * What the origin does *not* publish — and what this panel therefore does not
 * pretend to have — is `GET /modules/api/registry` (404 on this install). The
 * module list the panel shows is read from `/livedemo/api/installed`, which is
 * the endpoint that exists.
 */
import type { ManagerSession } from '@ixaya/manager-ui-vue';

export const INSTALLED = '/livedemo/api/installed';
export const OVERVIEW = '/livedemo/api/overview';
export const PROBE_READ = '/livedemo/api/probe/read';
export const PROBE_WRITE = '/livedemo/api/probe/write';
export const DASHBOARD = '/admin/api/dashboard';

/** `GET /livedemo/api/installed` — public, no key. */
export interface InstalledPackage {
  name: string;
  version: string;
  type: string;
}

export interface InstalledAnswer {
  php_version: string;
  packages: InstalledPackage[];
}

/** One row of `response.sessions` in `/livedemo/api/overview`. */
export interface DemoSessionRow {
  user_id: number;
  device_label: string;
  auth_method: string;
  created_at: string;
}

export interface DemoWikiPage {
  slug: string;
  title: string;
  visibility: string;
}

export interface DemoUser {
  id: number;
  username: string;
  email: string;
  active: number;
}

/** `GET /livedemo/api/overview` — needs `demo.read`, which both demo accounts hold. */
export interface OverviewAnswer {
  framework: string;
  php_version: string;
  wiki_pages: DemoWikiPage[];
  sessions: DemoSessionRow[];
  users: DemoUser[];
  generated_at: string;
}

/** `GET /livedemo/api/probe/read` and `/write`. */
export interface ProbeAnswer {
  permission: string;
  result: string;
  note: string;
}

/** `GET /admin/api/dashboard` — `LEVEL_ADMIN`. */
export interface DashboardAnswer {
  dashboard?: { users_count?: number };
  users_count?: number;
}

/** One module, as the install page names it. */
export interface ModuleRow {
  /** `wiki` — the module's own name, without the vendor prefix. */
  name: string;
  /** `ixaya/manager-module-wiki`. */
  packageName: string;
  /** `0.4.0`. */
  version: string;
}

const MODULE_PREFIX = 'ixaya/manager-module-';

/**
 * The modules of an install, in the order the Composer answer gave them, with
 * the vendor prefix taken off the name because that is how a module is called.
 *
 * Nothing is added: a package whose type is not `ixaya-manager-module` (the
 * framework itself, for instance) is not a module and is not in this list.
 */
export function modulesFromInstalled(answer: InstalledAnswer): ModuleRow[] {
  return answer.packages
    .filter((entry) => entry.type === 'ixaya-manager-module')
    .map((entry) => ({
      name: entry.name.startsWith(MODULE_PREFIX) ? entry.name.slice(MODULE_PREFIX.length) : entry.name,
      packageName: entry.name,
      version: entry.version,
    }));
}

/** The framework row of the same answer, for the screen's header. */
export function frameworkOf(answer: InstalledAnswer): InstalledPackage | null {
  return answer.packages.find((entry) => entry.name === 'ixaya/manager') ?? null;
}

/**
 * `2026-12-22 13:17:24+00` → `2026-12-22T13:17:24+00:00`.
 *
 * The origin writes a PostgreSQL timestamp; `MgrSessionList` formats ISO 8601
 * and is right not to guess. Only the separators are touched — the instant and
 * the offset are the server's.
 */
export function isoTimestamp(value: string): string {
  const iso = value.replace(' ', 'T');
  if (/[+-]\d{2}$/.test(iso)) return `${iso}:00`;
  return iso;
}

/**
 * The devices the account has open, in the design system's vocabulary.
 *
 * The demo seed publishes no session id, so the key is the pair the row does
 * carry (who, and when it was opened). `current` is left out: the endpoint does
 * not say which row is the browser asking, and inventing it would light the
 * wrong row as "this device".
 */
export function sessionsOf(rows: DemoSessionRow[]): ManagerSession[] {
  return rows.map((row) => ({
    id: `${row.user_id}:${row.created_at}`,
    device: row.device_label,
    lastSeen: isoTimestamp(row.created_at),
  }));
}

/** The permissions each probe exercises, as the module declares them. */
export interface ProbeSpec {
  id: 'read' | 'write' | 'dashboard';
  label: string;
  path: string;
  permission: string;
}

export const PROBES: readonly ProbeSpec[] = [
  { id: 'read', label: 'Read probe', path: PROBE_READ, permission: 'demo.read' },
  { id: 'write', label: 'Write probe', path: PROBE_WRITE, permission: 'demo.admin' },
  { id: 'dashboard', label: 'Admin dashboard', path: DASHBOARD, permission: 'LEVEL_ADMIN' },
];
