# Changelog

All notable changes to this project are documented here.
Format based on [Keep a Changelog](https://keepachangelog.com/).

## [Unreleased]

### Added

- Add `Badge`, `Spinner`, `Skeleton`, and `Separator` primitives in `src/components/ui/` and demonstrate them in the component showcase.
- Add `ButtonLink` in `src/components/ui/button-link.tsx` and adopt it in starter routes and route-state screens.
- Extract shared site navigation and footer components with documented customization guidance.
- Add browser coverage for shell navigation, current-page state, responsive widths, and short-page footer placement.

### Changed

- Render shared header and footer landmarks around route content.
- Split shared styles into `src/styles/`, move component showcase styles to `showcase.css`, and add the shared `cn()` helper in `src/lib/cn.ts`.
- Extract shared route error and not-found screens into reusable state components.
- Run Playwright end-to-end tests in Microsoft Edge, locally and in CI.

### Fixed

- Align the supported Node.js version and CI on Node.js 24.x.
