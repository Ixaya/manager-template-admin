/**
 * The demo's own state: which recorded account, and which scenario.
 *
 * None of this exists in the template. It is the knob the demonstration needs to
 * show, on a real screen, what the template does in each of the four states and
 * with a bundle whose integrity is wrong.
 *
 * It is kept in `sessionStorage` so a reload keeps the scenario — and it holds no
 * key of any kind: the demo's "session" is a boolean, and the transport in front
 * of it never had a real one to protect.
 */

export type Account = 'admin' | 'reader';
export type Scenario = 'normal' | 'empty' | 'error' | 'forbidden' | 'loading';

export interface DemoState {
  account: Account;
  /** What the registry answers. */
  registry: Scenario;
  /** What a module's own API answers. */
  module: Scenario;
  /** Adds the module whose bundle must be refused. */
  tampered: boolean;
  /** Whether the demo is signed in; signing out shows the real sign-in screen. */
  signedIn: boolean;
}

const KEY = 'manager-template-admin:demo';

const DEFAULTS: DemoState = { account: 'admin', registry: 'normal', module: 'normal', tampered: false, signedIn: true };

function read(): DemoState {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw === null) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<DemoState>;
    return { ...DEFAULTS, ...parsed };
  } catch {
    return { ...DEFAULTS };
  }
}

/** Plain object, not a Vue ref: the bar and the transport are not components. */
export const demo: DemoState = read();

export function saveDemo(): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(demo));
  } catch {
    /* A browser with storage disabled still runs the demo; it just forgets. */
  }
}

/** The URL the demo was opened with wins over the stored state: reproducible links. */
export function applyUrlOverrides(): void {
  const params = new URLSearchParams(window.location.search);
  const account = params.get('account');
  const registry = params.get('registry');
  const module = params.get('module');
  const tampered = params.get('tampered');
  const signin = params.get('signin');

  if (account === 'admin' || account === 'reader') demo.account = account;
  if (registry === 'normal' || registry === 'empty' || registry === 'error' || registry === 'forbidden' || registry === 'loading') {
    demo.registry = registry;
  }
  if (module === 'normal' || module === 'empty' || module === 'error' || module === 'forbidden' || module === 'loading') {
    demo.module = module;
  }
  if (tampered !== null) demo.tampered = tampered === '1' || tampered === 'true';
  /* The demonstration lands inside the backoffice, which is what it is for. A link
     that has to show the sign-in screen asks for it: `?signin=1`. */
  if (signin !== null) demo.signedIn = signin !== '1';
  saveDemo();
}
