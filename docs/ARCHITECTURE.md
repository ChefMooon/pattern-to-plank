# Pattern to Plank Architecture

This document describes the architecture implemented now. Pattern to Plank is in
early development: it designs face-grain and edge-grain strip cutting boards and
produces their build recipe.

## 1. Shape

The app is a client-rendered React 19 single-page application built with
Vite 8 and TanStack Router. TypeScript provides type safety, and styles use
vanilla CSS custom properties rather than a utility framework. The generated
site is static: `npm run build` outputs deployable files to `dist/`.

There is no application server or server-side rendering runtime. Browser routing
is composed in `src/routes/`, with `src/main.tsx` creating the router and
installing shared providers and route-level error and not-found components.

There are six routes: `/` (the home page),
`/design` (the board designer), `/recipe` (the build recipe and its print
layout), `/updates` (the changelog and post list), `/updates/$slug` (one post)
and `/about`. The header navigation links the five top-level pages.

The code for boards is split in two. `src/domain/` is plain TypeScript with no
React: `src/domain/shared/` holds units, species, allowances, ids and versioned
storage, and `src/domain/cutting-board/` holds board types, geometry, validation,
editing helpers (`editing.ts` for symmetry, reverse, palindrome, `MAX_MIRROR_STRIPS`,
`maxStripWidth`, and `maxFaceThickness`), the stock layout adapter, recipe generation,
example boards and undo history.
`src/features/cutting-board/` holds the board UI. One store there, provided by the
root route, keeps the open design, its history and the saved designs for `/`,
`/design` and `/recipe`.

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
| `src/features/cutting-board/` | Home page (`home-page.tsx`, `home.css`), Designer, Recipe page, Saved Designs dialog, starter picker, board thumbnail (`board-thumbnail.tsx`), recovery notice (`recovery-notice.tsx`), inline title rename (`rename-title.tsx`), species swatch picker (`species-picker.tsx`), phone toolbar hook (`use-phone-toolbar.ts`), currency formatter (`money.ts`), lazy 3D board viewport (`board-3d-viewport.tsx` and `three/` scene controller, camera presets, geometry builders, procedural wood materials), stock layout drawing, board store and feature CSS | Sizing, validation or storage rules |
| `src/domain/shared/` | Units and exact fit arithmetic, species catalog, allowances, ids and versioned storage | React or cutting-board UI |
| `src/domain/cutting-board/` | Board types, geometry, 3D layout model (`board-3d-model.ts`), validation, editing helpers (`editing.ts`), `cutlist-core` adapter, recipe, example boards and undo history | React or browser storage access |
| `content/posts/` | One Markdown file per post | Code, or formats outside the supported Markdown subset |
| `vite-plugins/` | Build-time content loading, validation and draft exclusion for `virtual:updates-content` | Browser or React code |
| `src/domain/updates/` | Changelog, post and Markdown parsing, content types and lookup | React or Node APIs |
| `src/features/updates/` | Updates page, post page, Markdown renderer and feature CSS | Parsing or `dangerouslySetInnerHTML` |
| `src/lib/` | Shared non-UI helpers | Route-specific presentation |
| `src/styles/` | Shared design tokens, base rules, layout, and UI component styles | Feature-specific presentation or utility syntax |
| `src/index.css` | Ordered imports for global CSS | Stylesheet rule ownership |
| `public/` | Files copied unchanged to the deployed root | Application source or build logic |
| `deployment/` | Optional host configuration examples | Automatic deployment or secrets |
| `e2e/` | Microsoft Edge journeys through Playwright | Component-unit coverage or native application behavior |
| `src/**/*.test.{ts,tsx}` | Vitest domain and component behavior in jsdom | Real browser top-layer or deployed-host behavior |
| `src/test/setup.ts` | Shared Vitest setup | End-to-end setup |
| `vite.config.ts` | Vite plugins, local dev/preview ports, and the `@` source alias | Deployment provider credentials |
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
`SiteHeader` holds the `Pattern to Plank` link to `/`, the main navigation built
from the typed route links in `src/components/nav-items.ts`, and the theme toggle. `SiteFooter` provides the shared footer landmark.

TanStack Router maps file routes to generated route definitions. Internal
navigation uses TanStack `Link`; route modules supply head metadata. A new page
opens at its top, going back restores the scroll position, and focus moves to the
main landmark when the link that was followed is gone. A change between the
blocked recovery view and the board on `/design` also opens at the top (without
adding a history entry) and moves focus to the heading when focus fell back to
the document body; resetting recovery on `/` does the same. On an empty device,
`/design` redirects to `/` unless the Designs dialog is open. The
root route composes the shared shell and supplies metadata defaults.
`SiteHeader` and `src/components/nav-items.ts` own shared navigation.

At build and dev time, the plugin in `vite-plugins/updates-content.ts` parses the
root `CHANGELOG.md` and `content/posts/*.md` into the `virtual:updates-content`
module, and invalid content fails the build. `draft: true` posts are included by
the development server and left out of production builds. `/updates` and
`/updates/$slug` render that data, and an unknown slug shows the not-found screen.

The `RouteError` and `RouteNotFound` components in `src/components/route-states.tsx`
use the shared `StatePanel` in `src/components/state-panel.tsx` and offer
recovery actions for route failures or unmatched addresses. `src/main.tsx`
registers them with TanStack Router. The browser host must serve
`index.html` for nested routes, while `public/_redirects` supplies the
Cloudflare Pages-style fallback rule for compatible hosts.

## 4. Data and storage

The app has no backend, database, or application API. User data stays on the
device, in two `localStorage` keys:

- `pattern-to-plank-theme`: the theme preference. The inline bootstrap in
  `index.html` and `src/components/theme-context.ts` must agree on the key and
  supported values.
- `pattern-to-plank-designs-v1`: the design library,
  `{ schemaVersion: 1, activeDesignId, designs }`, owned by
  `src/domain/shared/storage.ts`.

Lengths are stored as integer micrometers. Fits are judged in integer eighths of
a micrometer, in which 1/64" is a whole number: each stored value within 0.5 µm
of a 1/64" multiple is treated as exactly that multiple, any other value is taken
as it is, and the converted values are then added and compared with no
tolerance. `cutlist-core` receives the same integers. Rounding is for display
only, and a size shown rounded is marked with `≈`.

Reading never writes. A change to a design re-reads the library, applies only that
change and saves, after checking that the data on the device is still readable and
that the library could be loaded again. Open tabs follow each other through the
`storage` event: an open design changed elsewhere is taken in and its undo history
cleared, once any drag has ended, and one deleted elsewhere stays open and is
saved again by its next change. A failed save, such as full storage, is reported on screen. Undo history
keeps up to 50 steps for the open design, is not saved, and starts again when
another design is opened. The start unit and temporary session flag live in
the board store: the start unit initializes from the active saved design's unit
(otherwise inches), is held in memory only, and drives the unsaved sample
preview and Recipe page; the temporary session flag stays in memory so
continuing without overwriting unreadable saved data persists across routes.

Data that is damaged, from a newer schema version, or unreadable because storage
is blocked is never written over. The designer then offers a temporary in-memory
session, a download of the raw data when there is some, and, when storage itself
works, a reset that needs confirmation.

A design file is `{ format: 'pattern-to-plank-design', schemaVersion: 1,
exportedAt, design }`. An import that is not valid JSON, has another format or a
newer version, or has missing or invalid values is rejected and changes nothing.
An imported design whose id is taken gets a new one, so it never replaces a
saved design.

Introduce further persistence explicitly and record lasting boundaries in an ADR.
The app declares no environment variables. The browser test configuration reads
`PLAYWRIGHT_PORT` (see section 7).

## 5. Boundaries and invariants

- The deployed output is static and must not depend on an application server.
- Route screens use TanStack file routing and generated route registration.
- Shared controls preserve native semantics, keyboard operation, and accessible
  names.
- Light and dark themes preserve the shared CSS tokens and readable contrast.
- Every route prints light, black on white: `src/styles/base.css` overrides the
  color tokens and the theme's inline `color-scheme` in print. The 3D board view
  hides its WebGL canvas and camera toolbar in `@media print` and renders a
  static axonometric SVG fallback instead.
- The 3D board viewport (`board-3d-viewport.tsx`) is loaded lazily via
  `React.lazy` behind `Board3DErrorBoundary`, keeps `three` isolated in
  `src/features/cutting-board/three/`, and computes millimeter geometry from the
  pure domain model in `src/domain/cutting-board/board-3d-model.ts`.
- The theme bootstrap and provider use the same storage key and theme values.
- `dist/` is build output and must not be edited as source.
- Nested route refreshes require static-host fallback to `index.html`.
- Browser end-to-end tests do not replace deployed-host or assistive-technology
  validation.
- The default Vite base path is `/`; subdirectory deployments require matching
  Vite and TanStack base prefixes.

Product direction lives in [`VISION.md`](../VISION.md) and [`STRATEGY.md`](../STRATEGY.md).

## 6. External dependencies

React 19 renders the application and React DOM mounts it. TanStack Router
owns file routing and route metadata. Vite provides development and static
build tooling, with TypeScript enforcing source types.

`@chefmooon/cutlist-core` (pinned to 0.1.1) lays strips out on stock boards and
verifies each layout, and supplies the unit conversions. Only
`src/domain/cutting-board/cutlist-adapter.ts` calls its optimizer: it lays out
each species once per thickness its strips are milled to, so that a stock board
is planed to one thickness, locks
grain, sets the package's edge trim to 0 because allowances are already in each
strip size, and gives unpriced stock a stand-in price that only ranks layouts and
is never shown.

Fontsource supplies Inter Variable locally. Phosphor supplies the default
icon library. `three` (with `@types/three` in `devDependencies`) provides
imperative WebGL 3D rendering for the lazy 3D board preview. It is imported
only via named ES imports inside `src/features/cutting-board/three/` and
loaded asynchronously behind a dynamic import so it stays isolated in its own
lazy chunk and is never fetched on initial `/` or `/recipe` visits. ESLint,
Vitest, Testing Library, jsdom, and Playwright provide source validation and
automated tests.

The app includes no backend SDK or remote application service.

## 7. Build, run and deploy

The repository requires Node.js 24.x. `npm ci` installs locked
dependencies, `npm run dev` starts Vite on port `5185`, and `npm run build` runs TypeScript
project builds before generating `dist/`. `npm run preview` serves that output
locally on port `4185`.

GitHub Actions runs typecheck, lint, component tests, build, Microsoft Edge
browser tests, and browser artifact upload on pushes and pull requests.
Vitest is configured for `src/**/*.test.{ts,tsx}` and
`vite-plugins/**/*.test.ts` under jsdom. Playwright starts
Vite on `127.0.0.1:4186` (set `PLAYWRIGHT_PORT` to use another port), runs
Microsoft Edge tests from `e2e/`, and retains screenshots and traces under
`test-results/` on failures.

Deployment publishes `dist/` to a static host and configures SPA fallback.
`public/_redirects` contains `/* /index.html 200` for compatible hosts.
The optional `deployment/security-headers.example` must be adapted and its CSP
hash placeholder replaced before use.

## 8. Decisions

See [`docs/decisions/`](decisions/) for accepted architecture decisions.
The project keeps an architecture decision for the practice of maintaining
numbered ADRs.

## 9. Known gaps

There is no offcut inventory, end-grain design or chosen deployment target yet.
Each species has one stock board size per design. When two tabs change the same
design, the last write wins. Printing on
paper and dragging on a physical touch device are checked by hand.

Monitoring, rollback automation, hosting ownership, custom environment
variables, and project domains are not established by the repository.
Browser tests cannot verify a deployed host's rewrite behavior or security
header configuration.

## Reference

Use Phosphor (`@phosphor-icons/react`) as the default icon library. Hide decorative icons from assistive technology and give icon-only controls accessible names.

The theme tokens are Bench Slate, described in [`DESIGN.md`](DESIGN.md); light `--border-control` is `#848780`, dark `--border-control` is `#6f7885` and light `--success` is `#18784e`, set for contrast. `public/favicon.svg` is a strip-board mark in the Bench Slate colors.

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

Each item needs a stable `id`, visible text `label`, and either `onSelect` or `href`; optional `icon` content is decorative. Links render as native anchors and preserve modified clicks, `target`, `rel`, and `download`. Local `href` links perform normal document navigation. `align` accepts `start` (default) or `end`; `disabled` disables the trigger, `variant` accepts the shared Button variants, and optional `icon` and `className` props customize the trigger button (for example, compact icon-only mode on phones).

The component requires browser support for the native Popover API, renders in the top layer to avoid ancestor clipping, and stays within the visible viewport. Opening focuses an enabled item (or the menu when empty); arrow keys, Home/End, and typeahead navigate. Escape, Tab, selection, and outside interaction close it. Nested menus and form selection are intentionally unsupported.

`src/main.tsx` registers `RouteError` and `RouteNotFound` from `src/components/route-states.tsx`, built on `StatePanel` in `src/components/state-panel.tsx`, as the app-wide error and not-found components. The error screen offers **Try again** to reset the error and **Go home** to return to `/`. An unmatched route shows a 404 screen with **Go home**. Customize these components in `src/components/route-states.tsx`; add no duplicate route-level handlers unless a page needs different behavior.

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

Add `public/robots.txt`, `public/sitemap.xml`, or a web app manifest only when your project needs them. Customize their contents, URLs, and any manifest link in `index.html` for the deployed site and its base path; the repository does not supply a domain or these files.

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

See [`DESIGN.md`](DESIGN.md) for the app's typography, color, layout, icon, motion, and accessibility conventions.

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

Focus starts on the dialog, or on a descendant matching `initialFocusSelector` (use a valid CSS selector targeting a focusable element). Focus stays within the dialog and returns to its opener on close. Background scrolling is locked until all open modals close. Dialog styling uses the shared light/dark tokens.

## Automated tests

- `npm test` runs Vitest component tests with React Testing Library in jsdom.
- `npm run test:watch` watches component tests.
- Run `npm run test:e2e` for Microsoft Edge browser tests (`npx playwright install msedge` once if Edge is missing). The project tests in Edge rather than Playwright's bundled Chromium. Shell, not-found and Updates coverage is in `e2e/shell.spec.ts`, `e2e/not-found.spec.ts` and `e2e/updates.spec.ts`; designer, saved design, recipe, print and drag journeys are in `e2e/cutting-board.spec.ts`. `e2e/mobile.spec.ts` checks target sizes, page fit and strip editing by touch at five phone and tablet sizes, using the helpers in `e2e/touch.ts`.

Playwright starts its own Vite server on `127.0.0.1:4186` and stops it after the run. Leave that port free, or set `PLAYWRIGHT_PORT` to another one (the default is `4186`). Browser coverage checks the app's not-found navigation, modal keyboard focus, dismissal, focus restoration, narrow/medium/wide layouts, and form validation. Screenshots and traces for failures are saved under `test-results/`. Component tests mock dialog methods because jsdom does not implement the browser top layer; use browser tests to verify real focus behavior. CI runs both suites and uploads browser failure artifacts. These checks do not replace screen reader or deployed-host validation.
