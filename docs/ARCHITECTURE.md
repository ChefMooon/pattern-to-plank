# Web Static Template Architecture

This document describes the architecture implemented in the template now.
Adopters should replace starter content and fill in application-specific
boundaries while preserving the template patterns documented here.

## 1. Shape

The template is a client-rendered React 19 single-page application built with
Vite 8 and TanStack Router. TypeScript provides type safety, and styles use
vanilla CSS custom properties rather than a utility framework. The generated
site is static: `npm run build` outputs deployable files to `dist/`.

There is no application server or server-side rendering runtime. Browser routing
is composed in `src/routes/`, with `src/main.tsx` creating the router and
installing shared providers and route-level error and not-found components.

The TanStack Router Vite plugin generates `src/routeTree.gen.ts` from route
modules. Vite applies the React plugin and an `@` alias to `src/`.

## 2. Components

| Path | Owns | Must not |
|---|---|---|
| `src/main.tsx` | Router creation and app providers | Route-specific page composition and screen markup |
| `src/routes/__root.tsx` | Shared document metadata, skip link, page landmarks, outlet, and devtools | Route-only content or state |
| `src/routes/` | File-based route screens and route metadata | Generated route-tree edits or privileged operations |
| `src/routeTree.gen.ts` | Generated TanStack route registration | Manual edits |
| `src/components/` | Shared site header, footer, navigation items, theme behavior, reusable controls, and state panels | Product-specific route composition |
| `src/components/ui/` | Native, accessible primitives and interaction behavior | Route-owned data rules |
| `src/features/component-showcase/` | Demonstrations of the starter UI primitives and their showcase styles | Required application-only behavior |
| `src/lib/` | Shared non-UI helpers | Route-specific presentation |
| `src/styles/` | Shared design tokens, base rules, layout, and UI component styles | Feature-specific presentation or utility syntax |
| `src/index.css` | Ordered imports for global CSS | Stylesheet rule ownership |
| `public/` | Files copied unchanged to the deployed root | Application source or build logic |
| `deployment/` | Optional host configuration examples | Automatic deployment or secrets |
| `e2e/` | Microsoft Edge journeys through Playwright | Component-unit coverage or native application behavior |
| `src/**/*.test.tsx` | Vitest component behavior in jsdom | Real browser top-layer or deployed-host behavior |
| `src/test/setup.ts` | Shared Vitest setup | End-to-end setup |
| `vite.config.ts` | Vite plugins and the `@` source alias | Deployment provider credentials |
| `package.json` | Runtime dependencies and all documented npm commands | Ad hoc undocumented scripts |
| `.github/workflows/ci.yml` | Pull-request and push validation | Deployment or release publishing |

Route components belong in `src/routes/`; feature UI belongs in
`src/features/`; shared controls belong in `src/components/ui/`. Feature-specific
styles belong with the feature rather than becoming route-local duplicate
implementations. Shared tokens, base rules, layout, and UI component styles live
in `src/styles/` and load through `src/index.css`.

## 3. Key flows

`index.html` loads an inline theme bootstrap before React, then mounts
`src/main.tsx` into `#root`. The theme provider applies the selected system,
light, or dark state while `src/routes/__root.tsx` renders the skip link,
`SiteHeader`, main landmark with `<Outlet />`, `SiteFooter`, and devtools.
`SiteHeader` maps the typed route links from `src/components/nav-items.ts` and
includes the theme toggle. `SiteFooter` provides the shared footer landmark.

TanStack Router maps file routes to generated route definitions. Internal
navigation uses TanStack `Link`; route modules supply head metadata. The
root route composes the shared shell and supplies metadata defaults.
`SiteHeader` and `src/components/nav-items.ts` own shared navigation.

The `RouteError` and `RouteNotFound` components in `src/components/route-states.tsx`
use the shared `StatePanel` in `src/components/state-panel.tsx` and offer
recovery actions for route failures or unmatched addresses. `src/main.tsx`
registers them with TanStack Router. The browser host must serve
`index.html` for nested routes, while `public/_redirects` supplies the
Cloudflare Pages-style fallback rule for compatible hosts.

## 4. Data and storage

The starter does not define a backend, database, or application API. At runtime
it stores only theme preference under the `web-static-template-theme` local
storage key. The inline bootstrap in `index.html` and
`src/components/theme-context.ts` must agree on that key and supported values.

Application-specific data and persistence must be chosen explicitly and
documented in an ADR if they introduce lasting architecture boundaries.
Environment variables are not currently declared by the repository.

## 5. Boundaries and invariants

- The deployed output is static and must not depend on an application server.
- Route screens use TanStack file routing and generated route registration.
- Shared controls preserve native semantics, keyboard operation, and accessible
  names.
- Light and dark themes preserve the shared CSS tokens and readable contrast.
- The theme bootstrap and provider use the same storage key and theme values.
- `dist/` is build output and must not be edited as source.
- Nested route refreshes require static-host fallback to `index.html`.
- Browser end-to-end tests do not replace deployed-host or assistive-technology
  validation.
- The default Vite base path is `/`; subdirectory deployments require matching
  Vite and TanStack base prefixes.
- Template architecture claims must be verified against source rather than
  copied as application-specific requirements.

These boundaries help adopters retain a predictable template. Product vision
and strategy remain placeholders until project creation.

## 6. External dependencies

React 19 renders the application and React DOM mounts it. TanStack Router
owns file routing and route metadata. Vite provides development and static
build tooling, with TypeScript enforcing source types.

Fontsource supplies Inter Variable locally. Phosphor supplies the default
icon library. ESLint, Vitest, Testing Library, jsdom, and Playwright provide
source validation and automated tests.

No backend SDK or remote application service is included by the template.

## 7. Build, run and deploy

The repository requires Node.js 24.x. `npm ci` installs locked
dependencies, `npm run dev` starts Vite, and `npm run build` runs TypeScript
project builds before generating `dist/`. `npm run preview` serves that output
locally.

GitHub Actions runs typecheck, lint, component tests, build, Microsoft Edge
browser tests, and browser artifact upload on pushes and pull requests.
Vitest is configured for `src/**/*.test.{ts,tsx}` under jsdom. Playwright starts
Vite on `127.0.0.1:4173`, runs Microsoft Edge tests from `e2e/`, and retains
screenshots and traces under `test-results/` on failures.

Deployment publishes `dist/` to a static host and configures SPA fallback.
`public/_redirects` contains `/* /index.html 200` for compatible hosts.
The optional `deployment/security-headers.example` must be adapted and its CSP
hash placeholder replaced before use.

## 8. Decisions

See [`docs/decisions/`](decisions/) for accepted architecture decisions.
The project keeps an architecture decision for the practice of maintaining
numbered ADRs.

## 9. Known gaps

The template has no product-specific vision or strategy, application data
model, API, or deployment credentials. Adopters must replace the VISION and
STRATEGY stubs and fill in deployment-specific values.

Monitoring, rollback automation, hosting ownership, custom environment
variables, and project domains are not established by the repository.
Browser tests cannot verify a deployed host's rewrite behavior or security
header configuration.

## Starter customization and reference

## Customize the starter

Work through these files in order for a minimal rebrand:

1. **Project identity:** rename the package in `package.json` and update this README's title.
2. **Page content:** replace the sample Home content in `src/routes/index.tsx`, About content in `src/routes/about.tsx`, and the optional component examples in `src/features/component-showcase/`. Update each route's title and description metadata in `src/routes/` as well. Keep page titles and descriptions specific to their pages.
3. **Shared shell:** change navigation labels and destinations in `src/components/nav-items.ts`, footer copy in `src/components/site-footer.tsx`, and shared metadata defaults in `src/routes/__root.tsx`. `SiteHeader` owns navigation and the theme toggle; the root route composes the shell; individual routes supply their own page metadata.
4. **Browser defaults:** update the language, default title/description, and favicon reference in `index.html`. Add theme-color metadata if your project needs it. Replace `public/favicon.svg` with your own asset. `public/icons.svg` is an unused optional sprite; remove it if you do not need its symbols.
5. **Visual system:** adjust the light tokens under `:root` and dark tokens under `:root.dark` in `src/styles/tokens.css`. Shared styles are organized in `src/styles/`; component showcase styles live in `src/features/component-showcase/showcase.css`. [`DESIGN.md`](DESIGN.md) describes the typography, color, layout, icon, motion, and accessibility conventions.
6. **Theme behavior:** if you change the theme storage key, change it in both `src/components/theme-context.ts` and the pre-React theme bootstrap in `index.html`. The provider, bootstrap, storage key, and CSS palettes work together.

Use Phosphor (`@phosphor-icons/react`) as the default icon library. Hide decorative icons from assistive technology and give icon-only controls accessible names.

### Removing starter pieces

- To remove About, delete `src/routes/about.tsx`, remove its entry from `src/components/nav-items.ts`, remove the Home call-to-action in `src/routes/index.tsx`, and update `e2e/shell.spec.ts`, which also uses the About link and `/about` route. The route generator will update the generated tree.
- To remove the component showcase, delete `src/routes/components.tsx`, `src/features/component-showcase/`, `e2e/components.spec.ts`, and `e2e/dropdown.spec.ts`, and remove its entry from `src/components/nav-items.ts`. Its `.showcase*` styles live in `src/features/component-showcase/showcase.css` and are removed with that folder; no separate manual stylesheet step is needed. Keep or remove individual UI primitives based on whether the application uses them. The route generator updates the generated tree.
- **Toggle only:** remove the `ThemeToggle` import and render from `src/components/site-header.tsx`, then delete `src/components/theme-toggle.tsx` if nothing else imports it. Theme support remains available to the rest of the app.
- **Footer only:** remove the `SiteFooter` import and render from `src/routes/__root.tsx`, delete `src/components/site-footer.tsx`, and remove `.site-footer` from `src/styles/layout.css`.
- **All theme support:** remove the `ThemeProvider` import and wrapper from `src/main.tsx`, then check imports before deleting `src/components/theme-toggle.tsx`, `src/components/theme-context.ts`, and `src/components/theme-provider.tsx`. Remove the inline theme bootstrap from `index.html` and select or simplify one palette in `src/styles/tokens.css` (including removing unused dark-theme tokens and selectors).
- To remove router devtools, remove their import and render from `src/routes/__root.tsx` and uninstall `@tanstack/react-router-devtools`. Keep the TanStack Router Vite plugin, which generates the route tree.
- Remove unused assets such as `public/icons.svg` when no page references them. Keep `public/_redirects` when the host relies on that file for SPA fallback.

## Routes, errors, and not-found pages

- Add file routes in `src/routes/`; for example, `src/routes/projects.tsx` creates `/projects`.
- Use TanStack Router's `Link` for internal navigation.
- Put shared navigation in `src/components/site-header.tsx`, route destinations and labels in `src/components/nav-items.ts`, footer markup in `src/components/site-footer.tsx`, and compose shared landmarks in `src/routes/__root.tsx`.
- Route components are automatically split into separate chunks by the TanStack Router Vite plugin.
- Build reusable controls in `src/components/ui/`, starting with the native React `Button` in `button.tsx`.
- Use `ButtonLink` for navigation presented as a button and `Button` for an action; ordinary site navigation remains links.

Form controls such as `Input`, `Textarea`, `Select`, `Checkbox`, and `Radio` preserve native HTML props. Wrap a control in `Field` to generate its id and connect the label, help text, and error message:

```tsx
import { Field, FieldGroup } from '@/components/ui/field'
import { Input, Textarea, Select } from '@/components/ui/input'
import { Checkbox, Radio } from '@/components/ui/choice'

<Field label="Email address" required helpText="We will use this to reply." error={emailError}>
  <Input type="email" name="email" autoComplete="email" required />
</Field>
```

Each `Field` wraps one control. To use a stable control ID, set `id` on `Field`; it owns the nested control's ID. Extra `aria-describedby` IDs on the control are preserved alongside field help and errors. The field's `required` prop supplies the visible indicator; set native `required` on the control to enable validation.

Use `FieldGroup` with a legend for related options. `Card` composes `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, and `CardFooter`; set `CardTitle`'s `as` prop to match the page heading hierarchy. `Alert` supports `info`, `success`, `warning`, and `error`; it has no live role by default, so use `role="status"` or `role="alert"` only when a message should be announced. `Disclosure` wraps native `details` and `summary` behavior.

`Badge` communicates status through its text as well as its visual variant.
`Spinner` exposes a status label; pair it with visible text when a wait matters.
Use `Skeleton` to approximate the size of pending content and announce loading
on its containing region. `Separator` represents a thematic break and can be
hidden from assistive technology when used decoratively.

The `/components` route demonstrates these pieces and can be removed with its navigation link when a project no longer needs the showcase.

### Dropdown menus

Use `DropdownMenu` for a short list of actions and navigation links. Keep form values in the native `Select`.

```tsx
import { DropdownMenu } from '@/components/ui/dropdown-menu'

<DropdownMenu label="Document actions" align="end" items={[
  { id: 'duplicate', label: 'Duplicate', onSelect: duplicateDocument },
  { id: 'archive', label: 'Archive (unavailable)', disabled: true, onSelect: archiveDocument },
  { id: 'help', label: 'Read help', href: '/help', target: '_blank', rel: 'noopener' },
]} />
```

Each item needs a stable `id`, visible text `label`, and either `onSelect` or `href`; optional `icon` content is decorative. Links render as native anchors and preserve modified clicks, `target`, `rel`, and `download`. Local `href` links perform normal document navigation. `align` accepts `start` (default) or `end`; `disabled` disables the trigger and `variant` accepts the shared Button variants.

The component requires browser support for the native Popover API, renders in the top layer to avoid ancestor clipping, and stays within the visible viewport. Opening focuses an enabled item (or the menu when empty); arrow keys, Home/End, and typeahead navigate. Escape, Tab, selection, and outside interaction close it. Nested menus and form selection are intentionally unsupported. The `/components` example includes an action, links, and disabled states.

`src/main.tsx` registers `RouteError` and `RouteNotFound` from `src/components/route-states.tsx`, built on `StatePanel` in `src/components/state-panel.tsx`, as the app-wide error and not-found components. The error screen offers **Try again** to reset the error and **Go home** to return to `/`. An unmatched route shows a 404 screen with **Go home**. Adopters can customize these components in `src/components/route-states.tsx`; add no duplicate route-level handlers unless a page needs different behavior.

## Build and local preview

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
npm run preview
```

`build` writes the static site to `dist/`. `preview` serves that production build locally; it is useful for checking the built assets, but it cannot prove that a deployed host rewrites deep links correctly. GitHub Actions runs typecheck, lint, component tests, build, and browser tests on pushes and pull requests.

## Deployment handoff

This is a client-rendered SPA. Configure your static host to publish the contents of `dist/` and to serve the app's `index.html` for client-side routes. The included `public/_redirects` file is a Cloudflare Pages-style fallback rule (`/* /index.html 200`); use the equivalent rewrite or fallback mechanism for your host. Without a fallback, opening or refreshing a nested route may return a host-level 404.

An unknown route can display the app's 404 screen while the server responds with HTTP 200, because the fallback serves `index.html` before the client router determines that the route is unmatched. Rewrite behavior and HTTP status depend on the host; check its documentation and deployed responses if a true HTTP 404 is required.

Add `public/robots.txt`, `public/sitemap.xml`, or a web app manifest only when your project needs them. Customize their contents, URLs, and any manifest link in `index.html` for the deployed site and its base path; the template does not supply project-specific domains or these files.

The default Vite base path is `/`, for deployment at the domain root. For a subdirectory deployment, set Vite's `base` and the TanStack Router `basepath` in `src/main.tsx` to the same prefix. Check that the host fallback preserves that prefix and points to the correct `index.html`; the favicon reference uses Vite's `%BASE_URL%` placeholder. Review any asset paths you add for the same prefix behavior.

After deployment, verify in a real browser:

- The root page loads and its assets resolve.
- A nested route loads when opened directly and still works after a refresh.
- An unknown route displays the app's 404 screen.
- In a subdirectory deployment, route links, favicon, and other prefixed assets resolve under the prefix.

Local `npm run preview` does not verify the production host's rewrite/fallback behavior. Test direct route opens and refreshes on the deployed host.

## Security headers

`deployment/security-headers.example` is an optional example for static hosts that accept a headers file. It is outside `public/`, so it is not shipped as a public page. Review its directives against your actual hosting setup before adopting it. Its Content Security Policy contains a deliberately invalid hash placeholder: calculate and insert a SHA-256 source hash for the exact inline theme bootstrap in `index.html`, then regenerate it whenever that script changes. Do not deploy the placeholder as-is. The example is not a complete security audit or a claim that headers are active automatically.

## Design guidance

See [`DESIGN.md`](DESIGN.md) for the starter's typography, color, layout, icon, motion, and accessibility conventions.

## Modals and busy buttons

`Button` accepts `loading` and `fullWidth`. Loading preserves its content, disables the button, and sets `aria-busy`; supply meaningful visible text such as “Saving changes”. Full width fills the containing block.

`Modal` in `src/components/ui/modal.tsx` is a controlled native dialog:

```tsx
<Modal open={open} onClose={() => setOpen(false)} title="Edit profile"
  subtitle="Update your details"
  footer={<Button onClick={() => setOpen(false)}>Done</Button>}>
  <p>Dialog content</p>
</Modal>
```

Keep `open` in the caller and set it to false in `onClose`. The title provides the accessible name; the optional subtitle provides the description. Optional `header` and `footer` slots accept React content. Escape and backdrop clicks request closure by default; disable them with `closeOnEscape={false}` or `closeOnBackdropClick={false}`. `showCloseButton` defaults to true; `closeButtonLabel` customizes its accessible name and tooltip. Always provide an accessible way to finish or cancel.

Focus starts on the dialog, or on a descendant matching `initialFocusSelector` (use a valid CSS selector targeting a focusable element). Focus stays within the dialog and returns to its opener on close. Background scrolling is locked until all open modals close. Dialog styling uses the shared light/dark tokens. The component showcase includes an interactive example.

## Automated tests

- `npm test` runs Vitest component tests with React Testing Library in jsdom.
- `npm run test:watch` watches component tests.
- Run `npm run test:e2e` for Microsoft Edge browser tests (`npx playwright install msedge` once if Edge is missing). The project tests in Edge rather than Playwright's bundled Chromium; shell coverage verifies navigation, current-page state, responsive widths, and footer placement. The showcase and dropdown browser journeys are in `e2e/components.spec.ts` and `e2e/dropdown.spec.ts`.

Playwright starts its own Vite server on `127.0.0.1:4173` and stops it after the run. Leave that port free. Browser coverage checks the app's not-found navigation, modal keyboard focus, dismissal, focus restoration, narrow/medium/wide layouts, and form validation. Screenshots and traces for failures are saved under `test-results/`. Component tests mock dialog methods because jsdom does not implement the browser top layer; use browser tests to verify real focus behavior. CI runs both suites and uploads browser failure artifacts. These checks do not replace screen reader or deployed-host validation.
