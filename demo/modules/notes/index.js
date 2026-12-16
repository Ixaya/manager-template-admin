/*
 * Fixture module `notes` — the one whose bundle must never run.
 *
 * The demo build computes a real sha384 for this file and then declares a
 * DIFFERENT digest in the registry (see `demo/build-fixtures.mjs`). The host
 * fetches the bytes, hashes them, compares, and refuses: the screen says the
 * bundle is not the one the registry authorized, and this mount is never called.
 *
 * If this text ever appears in a browser under the demo, the integrity check is
 * broken — which is why it draws a loud, unmistakable marker.
 */

export const contract = 1;

export function mount({ element }) {
  element.textContent = 'INTEGRITY CHECK BYPASSED — this bundle should never have been executed.';
  return function unmount() {
    element.replaceChildren();
  };
}
