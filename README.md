# Pattern to Plank

Pattern to Plank will be a private, account-free web app for hobby woodworkers. You design a cutting board by editing it directly, using your offcuts first, and get the plan to build it. It is a static site, and your data stays on your device.

It is in early development: you can design strip cutting boards and print their build recipe. Offcut inventory and end grain are not supported yet.

> **AI disclosure:** This software was built with AI assistance under human design and review. Found a problem? Please report it.

## Features

- **Home** (`/`): continue the active design, reopen recent designs, browse all saved designs, or start a new board from an example, a blank board, or an imported file.
- **Designer** (`/design`): edit face-grain or edge-grain strips directly. Drag to reorder and resize with a mouse or touch, use the keyboard, or type exact sizes in inches or millimetres. Every edit can be undone.
- **Honest sizes:** saw kerf, jointing, flattening and end trim allowances are shown and editable. A board that does not fit the lumber stock stays drawable and says why.
- **Recipe** (`/recipe`): strip list, material needed, stock layouts and build steps, printable in black and white. Prices are optional.
- **Saved on your device:** several named designs with rename, duplicate, delete, and JSON export and import. There is no account and nothing is uploaded.
- **Updates** (`/updates`): the changelog and longer posts, each post with its own page.
- Light and dark themes and an About page.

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
| `npm run dev` | Starts the Vite development server on port 5185 | While developing and previewing routes |
| `npm run typecheck` | Runs TypeScript project build and type checks | Before a handoff or build |
| `npm run lint` | Runs ESLint across the repository | Before a handoff or build |
| `npm test` | Runs Vitest component tests in jsdom | Before a handoff or build |
| `npm run build` | Runs TypeScript checks and creates the static `dist/` bundle | Before local or production deployment |
| `npm run test:e2e` | Runs Microsoft Edge Playwright browser journeys | After UI, routing, or interaction changes |

End-to-end tests and screenshot capture use Microsoft Edge; if Edge is not installed, run `npx playwright install msedge` once. Playwright starts its own Vite server on `127.0.0.1:4186`; set `PLAYWRIGHT_PORT` to use another port. Use `npm run preview` to serve the production build locally on port 4185. Use `npm run test:watch` to watch component tests. `npm run capture:readme-screenshots` writes light and dark Designer screenshots (reached from the home page) to `docs/images/`.

TanStack Router watches `src/routes/` and generates `src/routeTree.gen.ts`; edit route files rather than the generated tree.

## Updates and posts

- **Changelog entry:** edit the root [CHANGELOG.md](CHANGELOG.md); `/updates` reads it at build time.
- **Post:** create `content/posts/<slug>.md` with `title`, `date` (`YYYY-MM-DD`) and `summary` between `---` lines, then the body. No code change is needed.
- Add `draft: true` to preview a post in `npm run dev`; production builds leave it out.
- **Supported Markdown:** `##`/`###`/`####` headings, paragraphs, single-level lists, blockquotes, fenced code blocks, `---`, `**bold**`, `*italic*`, inline `` `code` `` and safe links.
- Images, tables and nested lists fail validation, which stops the build.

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
