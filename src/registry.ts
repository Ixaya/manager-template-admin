import type { ModuleSlotEntry } from '@ixaya/manager-ui-vue';

import { REGISTRY_SCHEMA, SURFACE } from './config.ts';
import type { ModuleFrontend, ModuleRoute, RegistryModule, RegistryPayload, RegistryView } from './types.ts';

/**
 * The server declares a registry this template does not understand.
 *
 * Kept here rather than in the client so the refusal belongs to the reader of
 * the contract: the client only carries the answer.
 */
export class SchemaError extends Error {
  readonly schema: unknown;

  constructor(schema: unknown) {
    super(
      `The module registry answers schema ${String(schema)} and this template understands 1. ` +
        'Nothing was mounted: a newer response shape is not something to guess at.',
    );
    this.name = 'SchemaError';
    this.schema = schema;
  }
}

/**
 * Reading `GET /modules/api/registry` (`schema: 1`).
 *
 * The registry is the single source of truth for the interface this template
 * shows: which modules are active for this caller, which routes each one opens
 * for them, and where each one wants to be mounted. Nothing here decides access
 * — the routes that arrive are the routes the server allowed — and nothing here
 * invents a module the answer did not name.
 *
 * It is strict on purpose. A registry that answers a schema this template does
 * not know, or a module entry missing a field the contract requires, is refused
 * whole instead of being rendered halfway: a backoffice that mounts "most of"
 * a module is a backoffice where a missing route looks like a bug in the module.
 */

/** The response envelope is broken: not a verdict about access, a contract break. */
export class RegistryShapeError extends Error {
  constructor(problem: string) {
    super(`The module registry answered something this template cannot read: ${problem}.`);
    this.name = 'RegistryShapeError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown, where: string): string {
  if (typeof value !== 'string' || value === '') throw new RegistryShapeError(`${where} is not a string`);
  return value;
}

function optionalStr(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

function strList(value: unknown, where: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new RegistryShapeError(`${where} is not a list of strings`);
  }
  return value as string[];
}

function parseRoute(value: unknown, where: string): ModuleRoute {
  if (!isRecord(value)) throw new RegistryShapeError(`${where} is not an object`);
  const path = str(value.path, `${where}.path`);
  if (!path.startsWith('/')) throw new RegistryShapeError(`${where}.path (${path}) is not an absolute path`);
  return {
    path,
    label: str(value.label, `${where}.label`),
    permission: optionalStr(value.permission),
  };
}

function parseFrontend(value: unknown, where: string): ModuleFrontend {
  if (!isRecord(value)) throw new RegistryShapeError(`${where} is not an object`);

  const surfaces = strList(value.surfaces, `${where}.surfaces`);
  const routes = Array.isArray(value.routes) ? value.routes : [];
  const slots = value.slots === undefined ? [] : strList(value.slots, `${where}.slots`);

  return {
    package: optionalStr(value.package),
    version: optionalStr(value.version),
    entry: str(value.entry, `${where}.entry`),
    integrity: str(value.integrity, `${where}.integrity`),
    surfaces,
    routes: routes.map((route, index) => parseRoute(route, `${where}.routes[${index}]`)),
    slots,
  };
}

/**
 * The payload, or a refusal.
 *
 * Accepts both the wrapped REST shape (`{status, response}`) and the bare
 * `response` object, because a host that proxies the endpoint may strip the
 * envelope; what it never accepts is a different schema.
 */
export function parseRegistry(body: unknown): RegistryPayload {
  if (!isRecord(body)) throw new RegistryShapeError('the answer is not an object');

  const inner = isRecord(body.response) ? body.response : body;
  const schema = inner.schema;
  if (schema !== REGISTRY_SCHEMA) throw new SchemaError(schema);

  const modules = inner.modules;
  if (!Array.isArray(modules)) throw new RegistryShapeError('response.modules is not a list');

  return {
    schema: REGISTRY_SCHEMA,
    modules: modules.map((entry, index) => {
      const where = `response.modules[${index}]`;
      if (!isRecord(entry)) throw new RegistryShapeError(`${where} is not an object`);
      return {
        name: str(entry.name, `${where}.name`),
        version: optionalStr(entry.version),
        contract: typeof entry.contract === 'number' ? entry.contract : null,
        frontend: parseFrontend(entry.frontend, `${where}.frontend`),
      } satisfies RegistryModule;
    }),
  };
}

/** Where a module puts its entries: a route becomes one entry per slot it claims. */
function entryId(name: string, path: string): string {
  return `${name}.${path.replace(/^\//, '').replace(/\//g, '.')}`;
}

/**
 * The slots that name first-level sections: one entry per module, not one per
 * route.
 *
 * The catalogue says what each slot is for — `admin.nav.primary` holds "first-level
 * sections", `admin.nav.secondary` holds "per-module subsections" — so a module
 * that publishes three routes lands in the primary band once (its landing route,
 * the first one it declares) and in the secondary band three times. Putting every
 * route in the primary band is what turns a navigation into a list of links.
 */
const PRIMARY_SLOTS = new Set(['admin.nav.primary']);

/**
 * The payload as the shell uses it: the modules this template can mount, every
 * route those modules opened for this caller, and the slots they fill.
 *
 * A module whose bundle does not declare the `admin` surface is left out — it is
 * a portal or a public-site bundle, and mounting it here would be this template
 * deciding what another surface is for.
 */
export function buildRegistryView(payload: RegistryPayload): RegistryView {
  const modules = payload.modules.filter((module) => module.frontend.surfaces.includes(SURFACE));
  const slots: Record<string, ModuleSlotEntry[]> = {};
  const routes: RegistryView['routes'] = [];

  modules.forEach((module, moduleIndex) => {
    const declared = module.frontend.routes;
    declared.forEach((route) => routes.push({ ...route, module: module.name }));

    for (const slot of module.frontend.slots) {
      const entries = slots[slot] ?? (slots[slot] = []);
      const landing = PRIMARY_SLOTS.has(slot) ? declared.slice(0, 1) : declared;

      landing.forEach((route, index) => {
        entries.push({
          id: entryId(module.name, route.path),
          label: route.label,
          href: `#${route.path}`,
          /* The module order decides between modules; the route order inside one.
             Ties keep that order, which is the order the registry named. */
          order: PRIMARY_SLOTS.has(slot) ? moduleIndex * 10 : index * 10,
          module: module.name,
        });
      });
    }
  });

  return { modules, slots, routes };
}
