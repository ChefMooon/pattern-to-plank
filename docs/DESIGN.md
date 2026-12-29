# Design foundations

This document describes the visual design of Pattern to Plank. The chosen visual direction is **Bench Slate**: cool-neutral bench surfaces, a slate-blue accent, small corner radii, and monospaced measurements.

## Typography

- Inter Variable is the default sans-serif family (`--font-sans`), loaded locally from Fontsource.
- Measurements, rulers, counts, and prices use the `.mono` class (`--font-mono` with tabular numerals). It relies on installed system fonts; no mono font is bundled.
- Use the sans family for body copy and headings. Keep heading hierarchy semantic and clear, with one page-level `h1` per route.
- Prefer readable line lengths and concise copy; reserve larger, heavier type for the main page heading.

## Color and themes

- Semantic color, spacing, radius, focus, and layer tokens live in `src/styles/tokens.css` as CSS custom properties, with light values on `:root` and dark overrides on `:root.dark`.
- Token groups:
  - Surfaces: `--background`, `--surface`, `--surface-subtle`, `--surface-hover`, `--muted`, and `--well` (the board bench).
  - Text: `--foreground`, `--text-secondary`, `--muted-foreground`.
  - Accent: `--primary`, `--primary-hover`, `--primary-foreground`, `--accent-subtle`, `--accent-border`, `--focus`.
  - Borders: `--border` for structural dividers only, `--border-strong` for ruler lines and emphasized dividers, and `--border-control` for the boundaries of interactive controls. `--border-control` keeps at least 3:1 contrast on `--background`, `--surface`, `--surface-subtle`, `--surface-hover`, `--well`, and `--muted` in both themes.
  - Board drawing: `--ruler-tick`, `--ruler-major`, `--dim-line`, `--handle-bg`, `--board-shadow`, `--scroll-shadow` (the translucent edge marker on horizontally scrollable stock drawings; light `rgba(24, 26, 29, 0.22)`, dark `rgba(0, 0, 0, 0.6)`).
  - Status: `--danger`, `--success`, `--warning`, and the info, success, warning, and error surface and border pairs. Light `--success` keeps at least 4.5:1 as text on every surface above and on `--success-surface`.
  - Shape and spacing: `--radius` (4px), `--radius-sm` (3px), `--space-1` (0.25rem), `--space-2` (0.5rem), `--space-3` (0.75rem), `--space-4` (1rem), `--space-6` (1.5rem), and `--space-8` (2rem).
- Wood species colors are board data, not theme tokens.
- Avoid side-tab accent borders, gradient text or fills, glassmorphism, cards nested in cards, emoji as icons, decorative glows, heavy shadows on controls, and pill rounding on every element. The one allowed gradient exception is the functional fade and 1px edge on the stock drawing's scroll overlay (`--scroll-shadow`), which marks hidden content on both drawing fills.
- Components use named CSS classes and those shared tokens. Add project-specific styles in CSS rather than introducing utility-class syntax.
- Light and dark palettes must preserve readable text, visible borders, and clear focus indicators. Check contrast after changing tokens.
- The theme control supports system, light, and dark modes. Keep the storage key in `src/components/theme-context.ts` aligned with the pre-React bootstrap in `index.html`.

## Layout and responsive behavior

- Start with a single centered content column, generous spacing, and fluid page padding. Use wider layouts only when content benefits from them.
- `.page-content--workspace`, added alongside `.page-content`, is the full-bleed layout up to `90rem` for editor workspaces.
- Layer scale: `--z-base` (1), `--z-selected` (3), `--z-sticky` (10), `--z-skip` (20, the skip link). Use these tokens for `z-index`. Native modal dialogs and popover menus use the browser top layer above them.
- Navigation and page content should remain usable at narrow widths without horizontal scrolling. Recipe tables fit a phone; only the stock drawings scroll sideways, inside their card, and the page says so. While more of a stock drawing lies to the right on screen, an out-of-flow right-edge marker (`::after` on `.stock-layout__viewport[data-more]` using `--scroll-shadow`, `z-index: var(--z-base)` inside `isolation: isolate`, and `pointer-events: none`) supplements the swipe text and disappears when scrolled to the end or printed.
- On narrow containers (`max-width: 30rem`), starter cards keep the launch arrow top-aligned in the text column with end padding on the name so it never overlaps, and top-align the thumbnail mat. Below `26rem`, the secondary starter actions stack full-width in one column. On phones (`max-width: 37.5rem`), `.lead` steps down to `1rem` and non-workspace pages tighten vertical padding to `--space-4`. On very narrow screens (`max-width: 23rem`), the header tightens horizontal padding (`--space-2`), column gap (`--space-1`), and nav font size (`0.75rem`) with non-wrapping links so all five nav links and the theme button share one row from 320px. Between `37.51rem` and `44rem` (601–704px), the header tightens horizontal padding (`--space-2`), column gaps (`--space-2`), and nav font size (`0.875rem`) so the brand, five links, and theme button stay on one row.
- Touch screens (`pointer: coarse`) get controls of about 44px and transparent tap highlights (`-webkit-tap-highlight-color: transparent`). Set this in the shared styles, not per page.
- On non-coarse pointers (`@media not all and (pointer: coarse)`), when the narrowest strip would render below `10px`, thin-strip mode (`.drawing--thin`) enforces a `10px` (`0.625rem`) strip floor, hides the width ruler's scale ticks rather than showing a distorted scale, and displays `.board-miniature` in the summary bar to preserve true proportions. Strips shorter than `12px` hide their inline text label while keeping their accessible button name and showing a hover `title`.
- On touch screens the board is the editing view: every strip is at least 44px tall, in proportion to the others, and `.board-miniature` in the summary bar shows the true shape. When a board mixes very narrow and wide strips the proportions give way, and the width ruler drops its scale rather than show a wrong one; on phones (`(pointer: coarse) and (max-width: 40rem)`), uneven boards also collapse the blank width-ruler gutter and move the total width above the length ruler with a `" wide"` suffix.
- On phones (`(pointer: coarse) and (max-width: 40rem)`), the editor toolbar uses a two-row layout of 44px controls: a view row (`Edge`/`Face` grain labels and units) and an actions row (icon-only action buttons with the Designs trigger aligned to the end, omitting the duplicate toolbar Recipe link). The mobile resize handle moves inside the board's right edge at `(pointer: coarse) and (max-width: 479.98px)`, keeping a 48px × 44px touch target. At narrow widths (`max-width: 40rem`, any pointer), the summary bar adds a `Board and stock settings` jump button (`.editor__jump`).
- On a phone the selected strip's controls dock at the bottom of the screen while the board is in view, and come to rest under the board. From `40rem` the controls sit beside the board.
- In the designer bench, the summary bar (`.editor__summary`) stays visible even when a board is not buildable, showing status, dimensions, strip/board counts, miniature, and estimated cost. Safety warnings (`short-piece`, `narrow-rip`) appear in a collapsible `Disclosure` (`.editor__safety`) styled with `--warning-surface` and `--warning-border`.
- Strip species selection uses `SpeciesPicker`, a 4×2 grid of 8 native radio swatches (`role="radiogroup"`) on desktop and tablet, and collapses to the native `Select` paired with a color swatch (`.inspector__swatch`) on phones (`(pointer: coarse) and (max-width: 40rem)`) and short landscape touch screens (`max-height: 30rem`).
- No page-load entrance motion; existing `120ms ease` transitions only.
- Use semantic landmarks (`header`, labeled `nav`, `main`, `footer` as needed) and keep a visible keyboard focus path, including the skip link.
- Keep shared navigation in `SiteHeader` and route entries in `nav-items.ts`. Use TanStack `Link` so route navigation and `aria-current="page"` remain available to keyboard and assistive technology users.
- Keep the shared footer in `SiteFooter`, using existing border, spacing, and muted text tokens. Flexible main content keeps it at the bottom on short pages; the footer itself is not a focus stop.

### Home page

- Single centered column (`max-width: 52rem`) in order: `h1` heading and short `.lead`, any save error or recovery notice, **Your designs** (when saved designs exist and storage is not blocked: a 1px `--border` Continue box on `--surface`, up to 3 Recent designs excluding Continue sorted newest `updatedAt` first, and an outline All designs button), **Start a new board** (Units toggle, starters, blank board, and import, hidden while recovery blocks storage), and on a first visit only an outline **Preview sample recipe** link.
- Continue and recent rows use `BoardThumbnail` (`clamped`, fixed `5rem` mat column, aspect ratio clamped to `1..4`, empty `3:2` frame when a board has no strips). At `max-width: 30rem`, the Continue link spans the full width below the thumbnail and text.

## Components and motion

- Prefer native HTML elements and the shared `Button` component in `src/components/ui/button.tsx` for consistent interactive styling.
- Use `ButtonLink` for navigation presented as a button and `Button` for an action; keep ordinary site navigation as links.
- Form controls in `src/components/ui/` preserve native props. Use `Field` to associate a label, help text, and error with its nested control; use `FieldGroup` with a legend for related choices.
- Compose cards from their header, title, description, content, and footer parts. Choose a card title heading that follows the page's heading hierarchy.
- Alerts are static by default. Add `role="status"` or `role="alert"` when an updated message needs a live announcement. Disclosures use native `details` and `summary` elements.
- `DropdownMenu` groups actions and links using a native button and popover. It accepts optional `icon` and `className` trigger props (used for compact icon-only triggers on phones). Its nonmodal menu leaves page scrolling available, follows its trigger on scroll/resize, flips upward when needed, and constrains its width and height to the viewport. Items use shared surface, border, text, and focus tokens in both themes; opening and closing introduce no motion.
- Menu keyboard behavior: Enter/Space or Arrow Down opens at the first enabled item; Arrow Up opens at the last. Arrows wrap, Home/End jump, and typing matches item labels. Disabled items remain visible but cannot activate and are skipped by navigation. Escape and selection return focus to the trigger; Tab/Shift+Tab close and continue from the trigger in page order. Clicking or focusing outside dismisses the menu without stealing focus from the destination.
- Keep form choices in the native `Select`. Dropdown menus support single-level commands and links, not nested menus, selection widgets, or arbitrary interactive content.
- Keep interactive states distinguishable: hover, focus-visible, active, disabled, and invalid where applicable.
- Tool views have no page-load entrance animation.
- Interactive color, border, and press changes may transition over `120ms ease`, on named properties only (never `transition: all`). Dragging and resizing have no transition or lag.
- Button hover styles apply only under `@media (hover: hover)`, never to disabled buttons. Follow the same rule for new interactive controls.
- Honor `prefers-reduced-motion`; avoid adding motion that is required to understand a state change.
- Badge text carries the status meaning; color is supplementary.
- Pair a Spinner with visible text when the wait matters. It remains static under reduced motion.
- Live regions are announced reliably only when content changes inside an existing region.
- Skeletons should match the content footprint, and their containing region should announce that it is loading.
- Use Separator for real thematic breaks; set `aria-hidden="true"` when it is decorative.

## Icons

- Use **Phosphor** (`@phosphor-icons/react`) as the default icon library. Choose a consistent weight and size for related controls.
- Mark decorative icons `aria-hidden="true"`. Give icon-only controls an accessible name.

## Accessibility and page states

- Use native elements for their intended purpose, descriptive link labels, keyboard-operable controls, and visible focus.
- Keep one clear `h1` on each page and provide useful page titles and descriptions.
- Empty, not-found, and error states should explain what happened and offer a reasonable next action. Do not expose sensitive error details to visitors.
