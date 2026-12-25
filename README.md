# Pattern to Plank

Pattern to Plank will be a private, account-free web app for hobby woodworkers. You design a cutting board by editing it directly, using your offcuts first, and get the plan to build it. It is a static site, and your data stays on your device.

It is in early development: none of the design or planning features work yet.

> **AI disclosure:** This software was built with AI assistance under human design and review. Found a problem? Please report it.

## Features

No cutting board features are available yet. The app currently has:

- Placeholder Home and About pages.
- A component showcase with shared UI primitives.
- Light and dark themes.

## Prerequisites

Node.js **24.x** and npm (the version bundled with Node is sufficient). Browser tests also use Microsoft Edge.

## Installation

Install locked dependencies with `npm ci`.

## First run

Run `npm run dev` and open the local URL it prints. Stop the development server with **Ctrl+C** in its terminal when finished.

## Development

See [package.json](package.json) for the full list of npm scripts.

| Command | What it covers | When to run |
| --- | --- | --- |
| `npm run dev` | Starts the Vite development server | While developing and previewing routes |
| `npm run typecheck` | Runs TypeScript project build and type checks | Before a handoff or build |
| `npm run lint` | Runs ESLint across the repository | Before a handoff or build |
| `npm test` | Runs Vitest component tests in jsdom | Before a handoff or build |
| `npm run build` | Runs TypeScript checks and creates the static `dist/` bundle | Before local or production deployment |
| `npm run test:e2e` | Runs Microsoft Edge Playwright browser journeys | After UI, routing, or interaction changes |

End-to-end tests and screenshot capture use Microsoft Edge; if Edge is not installed, run `npx playwright install msedge` once. Use `npm run preview` to serve the production build locally. Use `npm run test:watch` to watch component tests. `npm run capture:readme-screenshots` writes light and dark home page screenshots to `docs/images/`.

TanStack Router watches `src/routes/` and generates `src/routeTree.gen.ts`; edit route files rather than the generated tree.

## Contributing

- Branch and commit with Conventional Commits.
- Run the development checks above before opening a change.
- Check the change against [VISION.md](VISION.md) and [STRATEGY.md](STRATEGY.md) (aligns and resist tests).
- Update `CHANGELOG.md`, `docs/ARCHITECTURE.md`, and add an ADR in `docs/decisions/` when warranted.
- Update `docs/DESIGN.md` when user-interface behavior or visual conventions change.

## Documentation index

- [Vision](VISION.md): what the app is and refuses.
- [Strategy](STRATEGY.md): what is wanted now.
- [Architecture](docs/ARCHITECTURE.md): implemented routes, components, build, tests, and deployment shape.
- [Design](docs/DESIGN.md): typography, color, layout, components, icons, and accessibility conventions.
- [Deployment](docs/HOW-TO-DEPLOY.md): static hosting, environment variables, verification, rollback, and monitoring.
- [Changelog](CHANGELOG.md): notable changes using Keep a Changelog.
- [Architecture decisions](docs/decisions/): durable records of accepted architecture choices.

## License

[MIT](LICENSE)
