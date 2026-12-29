# Pattern to Plank Agent Instructions

Pattern to Plank will be a private, account-free web app for hobby woodworkers
to design cutting boards, using offcuts first, and get the plan to build them.
It is in early development.

Before planning or implementing a change, read `VISION.md` and `STRATEGY.md`
and check the change against the vision's aligns and resist tests. If a change
conflicts with them, stop and ask the owner. When this file changes, keep it
consistent with `VISION.md`.

## Project boundaries
- Keep the application as a client-rendered React SPA built with Vite and
  TanStack Router. Do not add server-side rendering or a runtime server.
- Keep shared UI primitives in `src/components/ui/`, feature UI in
  `src/features/`, route screens in `src/routes/`, and global theme and route
  shell behavior in `src/main.tsx`, `src/routes/__root.tsx`, and
  `src/index.css`.
- Edit TanStack route files rather than `src/routeTree.gen.ts`; the Vite plugin
  generates the route tree.
- Preserve native HTML semantics and accessible keyboard behavior. Keep
  decorative icons hidden and give icon-only controls accessible names.
- Keep the theme storage key aligned between
  `src/components/theme-context.ts` and the bootstrap in `index.html`.
- Publish only static assets from `dist/` and preserve SPA fallback behavior
  for nested routes.
- Keep the app account-free, with user data on the device.
- Keep user-facing design conventions in `docs/DESIGN.md` and architecture
  facts in `docs/ARCHITECTURE.md`.
- Use Conventional Commit wording for commits and update documentation when
  behavior or boundaries change.

## Validation
- `npm run capture:readme-screenshots` writes a light and dark pair of Designer
  screenshots (reached from the home page) to `docs/images/`. The README does not show them yet.
- Use the commands and prerequisites in the README Development section:
  [README.md](README.md).
- Run focused tests for changed behavior, then the relevant full checks before
  handing off or deploying.

## Documentation
- [VISION.md](VISION.md): read before planning to understand what the app is and refuses.
- [STRATEGY.md](STRATEGY.md): read before planning to understand current focus and change triggers.
- [README.md](README.md): use for setup, commands, and deployment handoff.
- [Architecture](docs/ARCHITECTURE.md): read when changing routes, components, build, or deploy behavior.
- [Design guide](docs/DESIGN.md): read when changing visual direction, layout, components, or accessibility.
- [Deployment guide](docs/HOW-TO-DEPLOY.md): read before configuring or executing a deployment.
- [CHANGELOG.md](CHANGELOG.md): update for notable changes and follow its format.
- [Architecture decisions](docs/decisions/): read for accepted system decisions and add an ADR when warranted.
