/**
 * The transport this build ships with: the real Manager API.
 *
 * The file exists so the demo build can alias it (`vite.demo.config.ts`) to a
 * recorded transport without a single line of the application changing — the
 * screens, the host, the router and the guards under test are the same code in
 * both builds.
 */
import { API_BASE, SESSION_REVOCATION } from './config.ts';
import { createHttpTransport, type Transport } from './api.ts';

export type { Transport };

export function createTransport(): Transport {
  return createHttpTransport({ base: API_BASE, revoke: SESSION_REVOCATION });
}
