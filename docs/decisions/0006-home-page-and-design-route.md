# 6. Home page and design route

**Status:** Accepted

**Date:** 2026-12-29

## Context

Previously, `/` opened the cutting board editor directly for returning users and
only showed a starter picker when no saved designs existed. That made the root
route behave differently depending on local storage state and offered no stable
home screen for resuming recent work, browsing saved designs, switching
starting units, picking a starter, or importing a file before entering the
editor.

## Decision

`/` is now a dedicated home page (`src/routes/index.tsx`, `HomePage` in
`src/features/cutting-board/home-page.tsx`) with no automatic redirect into the
editor. It provides:

- A **Continue** section for the active saved design.
- Up to three recent saved designs (`MAX_RECENT = 3`).
- An **All designs** trigger that opens the Designs dialog (`DesignsModal`).
- Starting unit selection (`in` or `mm`), starter selection (`StarterPicker`),
  and file import.
- A first-visit sample link when `savedDesigns.length === 0 && !deletedElsewhere`.

The board editor lives at `/design` (`src/routes/design.tsx`, `BoardEditorPage`
in `src/features/cutting-board/board-editor-page.tsx`). When `/design` is
visited in the empty picking state (`!recovery && savedDesigns.length === 0 &&
!deletedElsewhere`), it redirects back to `/` (`<Navigate to="/" replace />`),
waiting while the Designs dialog is open (`!designsOpen`) so deleting the last
design inside the modal does not navigate away before the dialog closes.

## Consequences

Returning users land on `/` first and take one extra click (for example on
**Continue** or a recent design) to enter `/design`, reversing earlier advice
that auto-opened the editor on return visits. In exchange, `/` is predictable
for both first-time and returning users, keeps design management and starting
choices together, and avoids mixing the editor shell with an inline starter
picker on `/design`.

Parked / ruled out for now:

- Auto-redirecting returning users from `/` to `/design`.
- A dedicated `/designs` route; `DesignsModal` continues to serve the full
  saved-design list from both `/` and `/design`.
