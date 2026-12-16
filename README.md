# @ixaya/manager-template-admin

The default backoffice of [Manager](https://manager.ixaya.org): a Vue 3 application compiled to static
files that renders **nothing** from PHP. It signs a person in against the API, asks
`GET /modules/api/registry` which modules that account may mount, and draws their navigation, their
routes and their screens from that answer.

Adding a module does not touch this template, and turning one off does not either. The registry is the
interface.

- Documentation: <https://manager.ixaya.org/docs/admin-template>
- Running demonstration: <https://manager.ixaya.org/templates/admin/>
- Slot contract it declares: <https://manager.ixaya.org/docs/templates>

## What it owns

Two screens, and only two:

| Screen | What it is |
|---|---|
| Sign in | `MgrLoginForm` posts to `/auth/api/login`; a failure renders the envelope the server wrote |
| Overview | what the registry answered: the active modules, their routes, their bundle entry and digest |

Every other screen is a module. The router maps a path to the route the registry named for this caller;
a path no active module claims is answered with "This page does not exist", not with a guess.

## Install

```bash
npm install @ixaya/manager-template-admin @ixaya/manager-ui-vue @ixaya/manager-design-tokens
```

`vue` `^3.5` is a peer dependency. The template declares `template_contract: 1` in `template.json`
and the seven slots of the `admin` surface, so a module written for it works in any other template
that offers the same slots.

## Build

```bash
npm install
npm run typecheck     # vue-tsc --noEmit
npm test              # node --test tests/
npm run build         # vite build + the five refusals + the weight table
npm run validate      # validate-template: the slot contract, 14 rules
```

`npm run build` prints what is published, chunk by chunk, and fails when one of these stops being true:

1. the HTML the build publishes is a shell — the container carries no data;
2. it is not indexable and it declares its language;
3. its asset paths carry the mount point, so the same build works at `/` and under a prefix;
4. the module host is **not** in the initial load — whoever only signs in never downloads the code that
   executes a third-party bundle;
5. no byte of the demonstration is in the product build, and no module bundle is compiled into it.

Deployment is the files of `dist/` on any static host. The only deployment decisions live in
`src/config.ts`: where the API answers (`API_BASE`), how a session is revoked (`SESSION_REVOCATION`),
the registry schema understood (`REGISTRY_SCHEMA`) and the surface mounted (`SURFACE`).

## The module host, and what a bundle may do

A module publishes one ES module:

```js
export const contract = 1;

export function mount({ element, host }) {
  host.state({ variant: 'loading' });
  host
    .fetch('/invoices/api/invoices')          // only paths under /invoices/
    .then((payload) => render(element, payload))
    .catch((error) => host.state({ variant: 'error', error: error.envelope }));
  return () => {};                           // optional teardown, called on navigation
}
```

The host earns its four rules, and each one has a test in `tests/host.test.ts`:

1. **The declared bytes, or nothing.** The bundle is fetched, its digest compared against the
   `integrity` the registry declares, and the code that runs is the blob of the bytes that were
   hashed — never a second fetch of the URL.
2. **A closed API.** The bundle receives `module`, `route`, `fetch`, `notify`, `navigate` and `state`,
   frozen, and with no transport inside.
3. **No session key, ever.** The key lives in the transport's closure; `host.fetch` is a bound function
   that adds it on the way out. There is no object, property or storage entry to read it from.
4. **Its own API and no other.** `host.fetch` accepts a path under the module's own prefix, so a bundle
   cannot call `/auth/api/*` or another module's API with this person's session.

A sample of a hosted instance, with the four screen states and one bundle refused on purpose, is
built by `npm run build:demo` (see `demo/`). `DEMO_DEACTIVATED=invoices npm run build:demo` builds the
same demonstration with that module absent from the registry — the state `modules disable invoices`
leaves — which is how the navigation and the route table are shown to be derived from the answer.

## Repository layout

```
shell/AdminShell.vue     the armazón: header, two nav bands, content, footer, the seven slots
src/api.ts               the API client and the only place a URL or the session key is written
src/registry.ts          GET /modules/api/registry → modules, routes and slot entries
src/router.ts            path → screen, and the rule that a route exists only if the registry named it
src/host.ts              download, hash, refuse, mount, unmount
src/session.ts           checking → anonymous | authenticated, plus the registry's own failure
src/views/               sign in, overview, module screen, unknown path
template.json            template_contract 1, the slots, the components and the data it reads
demo/                    the recorded-answer build that is published at /templates/admin/
tests/                   node --test: host, registry, router, session, api
```

## License

MIT — see [LICENSE](LICENSE).
