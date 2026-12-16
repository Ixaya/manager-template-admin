/**
 * The three things a deployment decides, and nothing else.
 *
 * The template has no other configuration: the modules it shows, their routes
 * and their bundles all arrive from `GET /modules/api/registry` at run time.
 */

/** Where the API answers. Empty means the same origin that serves the template. */
export const API_BASE = '';

/**
 * How a session ends on the server.
 *
 * `manager-module-sessions` is not released yet (t_bd7df2c7 shipped the screen
 * for it), so `null` is the honest value today: signing out drops the key in
 * this tab and unmounts every module, and the key expires by its own TTL. The
 * day that module publishes its revoke route, this becomes one line —
 * `{ method: 'DELETE', path: '/sessions/api/current' }` — and nothing else in
 * the template changes.
 */
export const SESSION_REVOCATION: { method: 'POST' | 'DELETE'; path: string } | null = null;

/** The registry schema this template understands; anything else is refused. */
export const REGISTRY_SCHEMA = 1;

/** The surface this template mounts. A bundle that declares another is not for it. */
export const SURFACE = 'admin';

/** How long a registry answer is trusted before the shell asks again. */
export const REGISTRY_TTL_MS = 60_000;

/** Titles the document carries while navigating. */
export const PRODUCT_NAME = 'Manager';
