# Web Static Template

A starting point for accessible, responsive single-page web applications using React, TypeScript, TanStack Router, Vite, and local vanilla CSS components.

> **AI disclosure:** This software was built with AI assistance under human design and review. Found a problem? Please report it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/home-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="./docs/images/home-light.png">
  <img src="./docs/images/home-light.png" alt="Web Static Template home page">
</picture>

## Use this template

On GitHub, select **Use this template → Create a new repository**. This gives you a copy of the starter files with a fresh Git history. Clone your new repository, then follow [To launch](#to-launch) below.

Want to start locally instead? Select **Code → Download ZIP**, extract it into a folder named for your project, and run `git init -b main` from that folder.

## Rebrand checklist

Before publishing a project made from this template, check every rename surface:

| What to replace | File path |
| --- | --- |
| Package name and metadata | [package.json](package.json), [package-lock.json](package-lock.json) |
| Home, About, component examples, and page metadata | [src/routes/](src/routes/), [src/features/component-showcase/](src/features/component-showcase/) |
| Site name and shared metadata | [src/routes/__root.tsx](src/routes/__root.tsx) |
| Navigation labels and destinations | [src/components/nav-items.ts](src/components/nav-items.ts) |
| Shared header and footer copy | [src/components/site-header.tsx](src/components/site-header.tsx), [src/components/site-footer.tsx](src/components/site-footer.tsx) |
| Language, title, description, favicon, and optional theme-color | [index.html](index.html), [public/favicon.svg](public/favicon.svg) |
| Optional unused icon sprite | [public/icons.svg](public/icons.svg) |
| Light and dark visual tokens | [src/styles/tokens.css](src/styles/tokens.css), [docs/DESIGN.md](docs/DESIGN.md) |
| Theme storage key in both bootstrap and provider context | [index.html](index.html), [src/components/theme-context.ts](src/components/theme-context.ts) |
| License holder and year | [LICENSE](LICENSE) |
| Repository URL and authors if added | [package.json](package.json) |
| Title, examples, and project documentation | [README.md](README.md) |

## After you derive a project

Replace this README with your project's own README; use the app shape: what and why, screenshot, Features, Prerequisites, Installation, First run, Development, Contributing, Documentation index. Keep Development and Contributing, and delete the Use this template and Rebrand checklist sections.

## What is included

- React and TypeScript SPA with TanStack file routing and Vite.
- Accessible UI primitives, component showcase, and light and dark themes.
- Component tests, browser tests, and static hosting fallback example.

## To launch

Node.js **24.x** and npm (the version bundled with Node is sufficient) are required.

1. Install locked dependencies with `npm ci`.
2. Run `npm run dev` and open the local URL it prints.
3. Make a small change to the Home page in `src/routes/index.tsx` and confirm it appears in the browser.
4. Run `npm run typecheck`, `npm run lint`, and `npm run build` before handing off or deploying.

Stop the development server with **Ctrl+C** in its terminal when finished.

## Optional setup

Review the [deployment guide](docs/HOW-TO-DEPLOY.md) for static hosting and optional configuration.

## Usage

Visit the Home, About, and Components screens using the navigation. TanStack Router watches `src/routes/` and generates `src/routeTree.gen.ts`; edit route files rather than the generated tree.

See the [starter customization and reference](docs/ARCHITECTURE.md#starter-customization-and-reference) for component examples, routing, tests, and deployment guidance.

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

End-to-end tests and the README screenshot capture use Microsoft Edge; if Edge is not installed, run `npx playwright install msedge` once. Use `npm run preview` to serve the production build locally. Use `npm run test:watch` to watch component tests. Run `npm run capture:readme-screenshots` after visible UI changes.

## Contributing

- Branch and commit with Conventional Commits.
- Run the development checks above before opening a change.
- Check the change against `VISION.md` and `STRATEGY.md` (aligns and resist tests).
- Update `CHANGELOG.md`, `docs/ARCHITECTURE.md`, and add an ADR in `docs/decisions/` when warranted.
- Update `docs/DESIGN.md` when user-interface behavior or visual conventions change.

## Documentation

- [Vision](VISION.md): template purpose and the boundaries project creation must replace.
- [Strategy](STRATEGY.md): current focus and change triggers for the template or adopted project.
- [Architecture](docs/ARCHITECTURE.md): implemented routes, components, build, tests, and deployment shape.
- [Design](docs/DESIGN.md): typography, color, layout, components, icons, and accessibility conventions.
- [Deployment](docs/HOW-TO-DEPLOY.md): static hosting, environment variables, verification, rollback, and monitoring.
- [Changelog](CHANGELOG.md): notable template changes using Keep a Changelog.
- [Architecture decisions](docs/decisions/): durable records of accepted architecture choices.
- [Starter customization and reference](docs/ARCHITECTURE.md#starter-customization-and-reference): customization, components, testing, and deployment details.

## License

[MIT](LICENSE)
