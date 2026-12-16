import type { RegistryView } from './types.ts';

/**
 * Where the backoffice is, and what exists there.
 *
 * All of it is pure: a path in, a screen out. Keeping it out of the components is
 * what makes the two rules testable:
 *
 *  1. a route exists for this person **only** if the registry named it — the
 *     server filters by permission, so the route table *is* the permission set,
 *     and there is no second list in the browser that could drift from it;
 *  2. a path that reaches into a module the person can see but into a route the
 *     server did not open is not answered here: it is mounted and the module's
 *     own request is the one that gets the 403, because the backend is the only
 *     thing that can answer it.
 *
 * The router is hash-based and has no dependency: the template is served as
 * static files from whatever prefix a host chooses, and a history-API router
 * would ask that host for rewrites this template is not entitled to.
 */

export const OVERVIEW_PATH = '/';

export type Resolved =
  | { kind: 'overview' }
  | { kind: 'module'; module: string; path: string; label: string; permission: string | null }
  | { kind: 'module-refused'; module: string; path: string }
  | { kind: 'unknown' };

/** `#/wiki/`, `/wiki`, `wiki?x=1` and `#` all become `/wiki`; nothing becomes `/`. */
export function normalizePath(input: string): string {
  let raw = input;
  const hashIndex = raw.indexOf('#');
  if (hashIndex >= 0) raw = raw.slice(hashIndex + 1);
  const queryIndex = raw.indexOf('?');
  if (queryIndex >= 0) raw = raw.slice(0, queryIndex);

  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === '/') return OVERVIEW_PATH;

  const withoutTrailing = trimmed.replace(/\/+$/, '');
  const withLeading = withoutTrailing.startsWith('/') ? withoutTrailing : `/${withoutTrailing}`;
  return withLeading === '' ? OVERVIEW_PATH : withLeading;
}

/** The address of a screen, as the links of the shell write it. */
export function hrefFor(path: string): string {
  return `#${normalizePath(path)}`;
}

function segments(path: string): string[] {
  return normalizePath(path)
    .split('/')
    .filter((part) => part !== '');
}

/**
 * Which screen a path names, given what the registry answered for this person.
 *
 * `module-refused` is not a 404: the module is one this person can see, so the
 * template mounts it and lets its own request be the one the server refuses.
 * `unknown` is a path no active module claims at all.
 */
export function resolvePath(path: string, view: RegistryView | null): Resolved {
  const normalized = normalizePath(path);
  if (normalized === OVERVIEW_PATH) return { kind: 'overview' };
  if (view === null) return { kind: 'unknown' };

  const exact = view.routes.find((route) => normalizePath(route.path) === normalized);
  if (exact) {
    return {
      kind: 'module',
      module: exact.module,
      path: normalized,
      label: exact.label,
      permission: exact.permission,
    };
  }

  /* Deepest shared prefix wins, so `/invoices/2026/7` belongs to the module that
     publishes `/invoices` and not to an unrelated one that publishes `/i`. */
  const target = segments(normalized);
  let match: { module: string; shared: number } | null = null;

  for (const route of view.routes) {
    const candidate = segments(route.path);
    let shared = 0;
    while (shared < candidate.length && shared < target.length && candidate[shared] === target[shared]) shared += 1;
    if (shared === 0) continue;
    if (match === null || shared > match.shared) match = { module: route.module, shared };
  }

  if (match !== null) return { kind: 'module-refused', module: match.module, path: normalized };
  return { kind: 'unknown' };
}

/** The entry to mark `aria-current="page"`: a nav entry whose screen is this one. */
export function activeHref(path: string, view: RegistryView | null): string | null {
  const normalized = normalizePath(path);
  if (view === null) return null;
  const route = view.routes.find((candidate) => normalizePath(candidate.path) === normalized);
  return route ? hrefFor(route.path) : null;
}

/** The routes of one module, as the secondary band shows them. */
export function routesOfModule(view: RegistryView | null, module: string): RegistryView['routes'] {
  if (view === null) return [];
  return view.routes.filter((route) => route.module === module);
}

/** The module a path belongs to, when it belongs to one. */
export function moduleOfPath(path: string, view: RegistryView | null): string | null {
  const resolved = resolvePath(path, view);
  if (resolved.kind === 'module' || resolved.kind === 'module-refused') return resolved.module;
  return null;
}

/** The module entry the registry named for this module, or nothing. */
export function findModule(view: RegistryView | null, name: string): RegistryView['modules'][number] | null {
  if (view === null) return null;
  return view.modules.find((module) => module.name === name) ?? null;
}
