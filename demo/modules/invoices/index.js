/*
 * Fixture module `invoices` — two routes, one of them behind a permission the
 * demo's reader account does not hold.
 *
 * This is the fixture that proves the point of the whole card: `/invoices/audit`
 * is dropped from the registry for that account (so it is not in the menu and not
 * in the router), and forcing the address still mounts the module — whose own
 * request is the one the server answers 403 to. The screen then says so, with the
 * server's sentence.
 */

export const contract = 1;

const COLUMNS = [
  { key: 'id', label: 'Invoice' },
  { key: 'customer', label: 'Customer' },
  { key: 'status', label: 'Status' },
  { key: 'total', label: 'Total', numeric: true },
];

export function mount({ element, host }) {
  let disposed = false;
  const audit = host.route.endsWith('/audit');

  host.state({ variant: 'loading', title: audit ? 'Loading the audit trail' : 'Loading invoices' });

  host
    .fetch(audit ? '/invoices/api/audit' : '/invoices/api/invoices')
    .then(function (payload) {
      if (disposed) return;
      const rows = (payload && payload.invoices) || [];
      if (rows.length === 0) {
        host.state({
          variant: 'empty',
          title: audit ? 'No audit entries' : 'No invoices',
          description: audit
            ? 'Nothing has been recorded for this account yet. The first change to an invoice appears here.'
            : 'No invoice matches this account. When billing issues one, it appears here.',
        });
        return;
      }
      host.state(null);
      renderTable(element, {
        title: audit ? 'Audit trail' : 'Invoices',
        lede: audit
          ? 'Route /invoices/audit, declared with the permission invoices.audit.'
          : 'Route /invoices, declared with the permission invoices.read.',
        caption: rows.length + ' row(s)',
        columns: audit
          ? [
              { key: 'at', label: 'When' },
              { key: 'actor', label: 'Who' },
              { key: 'action', label: 'What' },
            ]
          : COLUMNS,
        rows: rows,
      });
    })
    .catch(function (error) {
      if (!disposed) handleFailure(host, error, audit ? 'invoices.audit' : 'invoices.read');
    });

  return function unmount() {
    disposed = true;
    element.replaceChildren();
  };
}
