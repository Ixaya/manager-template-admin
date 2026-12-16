import { demo, saveDemo, type Account, type Scenario } from './control.ts';

/**
 * The bar the demonstration needs and the product does not have.
 *
 * It lives in the demo build only: the production bundle has no such element and
 * `scripts/build-demo.mjs` fails if one appears outside `dist-demo/`. Each control
 * writes the demo state and reloads — a reload is the honest way to see what the
 * template does on a cold start, which is where the registry is read.
 */

const SCENARIOS: { value: Scenario; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'loading', label: 'Loading (never answers)' },
  { value: 'empty', label: 'Empty' },
  { value: 'error', label: 'Server error (500)' },
  { value: 'forbidden', label: 'No permission (403)' },
];

function select(
  label: string,
  options: { value: string; label: string }[],
  value: string,
  onChange: (next: string) => void,
): HTMLLabelElement {
  const wrapper = document.createElement('label');
  wrapper.className = 'demo-bar__field';
  wrapper.textContent = label;

  const control = document.createElement('select');
  control.className = 'demo-bar__control';
  for (const option of options) {
    const entry = document.createElement('option');
    entry.value = option.value;
    entry.textContent = option.label;
    entry.selected = option.value === value;
    control.appendChild(entry);
  }
  control.addEventListener('change', () => onChange(control.value));
  wrapper.appendChild(control);
  return wrapper;
}

function reloadWith(mutate: () => void): void {
  mutate();
  saveDemo();
  window.location.reload();
}

export function mountDemoBar(): void {
  const bar = document.createElement('aside');
  bar.className = 'demo-bar';
  bar.setAttribute('aria-label', 'Demonstration controls');

  const head = document.createElement('p');
  head.className = 'demo-bar__head';
  head.textContent = 'Demonstration build — recorded answers from a Manager instance';
  bar.appendChild(head);

  const fields = document.createElement('div');
  fields.className = 'demo-bar__fields';

  fields.appendChild(
    select(
      'Account',
      [
        { value: 'admin', label: 'Admin (all sections)' },
        { value: 'reader', label: 'Reader (no invoices.audit)' },
      ],
      demo.account,
      (next) => reloadWith(() => (demo.account = next as Account)),
    ),
  );

  fields.appendChild(
    select('Registry answers', SCENARIOS, demo.registry, (next) => reloadWith(() => (demo.registry = next as Scenario))),
  );

  fields.appendChild(
    select('Module answers', SCENARIOS, demo.module, (next) => reloadWith(() => (demo.module = next as Scenario))),
  );

  const tampered = document.createElement('label');
  tampered.className = 'demo-bar__field demo-bar__field--check';
  const tamperedInput = document.createElement('input');
  tamperedInput.type = 'checkbox';
  tamperedInput.checked = demo.tampered;
  tamperedInput.addEventListener('change', () => reloadWith(() => (demo.tampered = tamperedInput.checked)));
  tampered.appendChild(tamperedInput);
  tampered.appendChild(document.createTextNode(' Add a module whose bundle is not the declared one'));
  fields.appendChild(tampered);

  if (demo.signedIn) {
    const out = document.createElement('button');
    out.type = 'button';
    out.className = 'demo-bar__button';
    out.textContent = 'Sign out';
    out.addEventListener('click', () => {
      demo.signedIn = false;
      saveDemo();
      window.location.hash = '#/';
      window.location.reload();
    });
    fields.appendChild(out);
  }

  bar.appendChild(fields);
  document.body.appendChild(bar);
  document.body.classList.add('demo-body');
}
