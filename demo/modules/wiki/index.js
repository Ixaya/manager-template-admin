/*
 * Fixture module `wiki` — a demonstration module, not a product module.
 *
 * It is a real bundle: it is fetched, hashed, verified and executed by the host
 * exactly like a third-party one. What it renders is a table of pages, and it
 * asks the host for the four states instead of drawing its own.
 */

export const contract = 1;

export function mount({ element, host }) {
  let disposed = false;

  host.state({ variant: 'loading', title: 'Loading the wiki', description: 'The module asks its own API for the pages.' });

  host
    .fetch('/wiki/api/pages')
    .then(function (payload) {
      if (disposed) return;
      const rows = (payload && payload.pages) || [];
      if (rows.length === 0) {
        host.state({
          variant: 'empty',
          title: 'No pages yet',
          description: 'This wiki has no page your account may read. A page created by an editor appears here.',
        });
        return;
      }
      host.state(null);
      renderTable(element, {
        title: 'Wiki pages',
        lede: 'Fetched through host.fetch — the module never sees the session key the host adds on the way out.',
        caption: rows.length + ' page(s) readable by this account',
        columns: [
          { key: 'title', label: 'Page' },
          { key: 'author', label: 'Author' },
          { key: 'updated', label: 'Updated' },
        ],
        rows: rows,
      });
    })
    .catch(function (error) {
      if (!disposed) handleFailure(host, error, 'wiki.read');
    });

  return function unmount() {
    disposed = true;
    element.replaceChildren();
  };
}
