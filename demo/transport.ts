import { ApiError, type Credentials, type RequestOptions, type SignInPayload, type Transport } from '../src/api.ts';
import { buildRegistryView } from '../src/registry.ts';
import type { RegistryModule, RegistryPayload } from '../src/types.ts';
import { demo, saveDemo } from './control.ts';
import fixture from './generated/registry.json';

/**
 * The recorded transport: the same interface the real one implements, answering
 * what a running Manager instance answered, with the knobs the demo needs.
 *
 * Everything the demonstration is *about* stays real. The application is not
 * mocked: the same router guesses nothing, the same host downloads, hashes and
 * executes the bundles, the same guard decides that a route the registry did not
 * name does not exist, and the same `ApiError` carries the envelope. What is
 * recorded here is only what a server would have said.
 *
 * Two of the answers are verbatim from the framework. The 403 is the sentence
 * `Registry.php` writes when the caller lacks `modules.registry`; the 500 is the
 * suppressed production envelope, `{status: 0, message: 'An unexpected error
 * occurred.'}` and nothing else, because a 5xx must not tell a caller which
 * internal failure it hit.
 */

const PROFILES: Record<string, SignInPayload['profile']> = {
  admin: { id: 1, email: 'admin@example.test', username: 'admin', first_name: 'Ada', last_name: 'Ixaya' },
  reader: { id: 2, email: 'reader@example.test', username: 'reader', first_name: 'Rita', last_name: 'Lector' },
};

function apiError(status: number, message: string, detail?: Record<string, unknown>): ApiError {
  return new ApiError(status, {
    status: 0,
    message,
    httpStatus: status,
    ...(detail ? { error: detail } : {}),
  });
}

/** A scenario that never answers: the screen stays in its loading state. */
const NEVER = new Promise<never>(() => {});

const WIKI_PAGES = [
  { id: 'p-1', title: 'How a module declares its interface', author: 'Ada Ixaya', updated: '2026-12-14' },
  { id: 'p-2', title: 'The slot contract, in one page', author: 'Ada Ixaya', updated: '2026-12-15' },
  { id: 'p-3', title: 'What the registry refuses to tell a template', author: 'Rita Lector', updated: '2026-12-16' },
];

const INVOICES = [
  { id: 'INV-0001', customer: 'Northwind Studio (example.com)', status: 'paid', total: '1,240.00' },
  { id: 'INV-0002', customer: 'Blue Harbor SL (example.com)', status: 'open', total: '860.50' },
  { id: 'INV-0003', customer: 'Riverside Labs (example.com)', status: 'draft', total: '2,100.00' },
];

const AUDIT = [
  { at: '2026-12-16 09:12', actor: 'admin@example.test', action: 'Invoice INV-0002 marked open' },
  { at: '2026-12-15 18:40', actor: 'admin@example.test', action: 'Invoice INV-0001 paid' },
];

/** The module entries the registry answers for the account that is signed in. */
function registryPayload(): RegistryPayload {
  const account = fixture.accounts[demo.account as keyof typeof fixture.accounts];
  const dropped = new Set<string>(account.dropped);
  const tampered = demo.tampered;

  const modules: RegistryModule[] = [];
  for (const name of [...account.modules, ...(tampered ? ['notes'] : [])]) {
    const source = fixture.modules[name as keyof typeof fixture.modules];
    const routes = source.frontend.routes.filter((route) => !dropped.has(route.path));
    /* A module whose every route is closed contributes no interface: the server
       leaves it out, and the template must not invent one either. */
    if (routes.length === 0) continue;
    modules.push({
      name: source.name,
      version: source.version,
      contract: source.contract,
      frontend: {
        ...source.frontend,
        entry: absoluteEntry(source.frontend.entry),
        routes: routes.map((route) => ({ ...route, permission: route.permission ?? null })),
      },
    });
  }

  return { schema: 1, modules };
}

/** The demo serves its bundles under the build's base, wherever that is. */
function absoluteEntry(entry: string): string {
  return new URL(entry, new URL(import.meta.env.BASE_URL, window.location.origin)).href;
}

function moduleAnswer(path: string): unknown {
  if (demo.module === 'loading') return NEVER;
  if (demo.module === 'error') {
    throw apiError(500, 'An unexpected error occurred.');
  }
  if (demo.module === 'forbidden') {
    throw apiError(403, 'You are not allowed to see this screen.', { class: 'MGR_Auth_exception' });
  }

  const empty = demo.module === 'empty';
  if (path === '/wiki/api/pages') return { pages: empty ? [] : WIKI_PAGES };
  if (path === '/invoices/api/invoices') return { invoices: empty ? [] : INVOICES };
  if (path === '/invoices/api/audit') {
    if (demo.account === 'reader') {
      throw apiError(403, 'You are not allowed to see the audit trail of this account.', {
        class: 'MGR_Auth_exception',
      });
    }
    return { invoices: empty ? [] : AUDIT };
  }
  if (path === '/notes/api/notes') return { notes: [] };

  throw apiError(404, 'The page you requested was not found.', { heading: '404 Page Not Found' });
}

export function createTransport(): Transport {
  return {
    async signIn(credentials: Credentials): Promise<SignInPayload> {
      /* The demo has no accounts to check: any password but "wrong" signs in, so
         the sign-in screen can be exercised without a backend. */
      if (credentials.password === 'wrong') {
        throw apiError(401, 'Username/password incorrect');
      }
      const profile = PROFILES[demo.account] as SignInPayload['profile'];
      demo.signedIn = true;
      saveDemo();
      return { profile, apiKey: `demo-${demo.account}` };
    },

    async profile(): Promise<SignInPayload['profile']> {
      return PROFILES[demo.account] as SignInPayload['profile'];
    },

    async registry(): Promise<RegistryPayload> {
      if (demo.registry === 'loading') return NEVER;
      if (demo.registry === 'forbidden') {
        throw apiError(403, 'You are not allowed to see the module registry.');
      }
      if (demo.registry === 'error') {
        throw apiError(500, 'An unexpected error occurred.');
      }
      if (demo.registry === 'empty') return { schema: 1, modules: [] };
      return registryPayload();
    },

    async request<T>(path: string, _options: RequestOptions = {}): Promise<T> {
      const answer = moduleAnswer(path);
      /* The host hands the module the payload under `response`, the way the real
         client unwraps the REST envelope. */
      return answer as T;
    },

    async signOut(): Promise<void> {
      demo.signedIn = false;
      saveDemo();
    },

    hasKey(): boolean {
      return demo.signedIn;
    },
  };
}

/** Exported for the demo bar: how many modules the current account would get. */
export function visibleModuleCount(): number {
  return buildRegistryView(registryPayload()).modules.length;
}
