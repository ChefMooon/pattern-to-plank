# Design foundations

This document describes the visual defaults in the starter. Treat them as a coherent starting point and adapt them to the product's audience and content.

## Typography

- Inter Variable is the default sans-serif family, loaded locally from Fontsource.
- Use the sans family for body copy and headings. Keep heading hierarchy semantic and clear, with one page-level `h1` per route.
- Prefer readable line lengths and concise copy; reserve larger, heavier type for the main page heading.

## Color and themes

- Semantic color, spacing, radius, and focus tokens live in `src/styles/tokens.css` as CSS custom properties.
- Components use named CSS classes and those shared tokens. Add project-specific styles in CSS rather than introducing utility-class syntax.
- Light and dark palettes must preserve readable text, visible borders, and clear focus indicators. Check contrast after changing tokens.
- The theme control supports system, light, and dark modes. Keep the storage key in `src/components/theme-context.ts` aligned with the pre-React bootstrap in `index.html`.

## Layout and responsive behavior

- Start with a single centered content column, generous spacing, and fluid page padding. Use wider layouts only when content benefits from them.
- Navigation and page content should remain usable at narrow widths without horizontal scrolling.
- Use semantic landmarks (`header`, labeled `nav`, `main`, `footer` as needed) and keep a visible keyboard focus path, including the skip link.
- Keep shared navigation in `SiteHeader` and route entries in `nav-items.ts`. Use TanStack `Link` so route navigation and `aria-current="page"` remain available to keyboard and assistive technology users.
- Keep the shared footer in `SiteFooter`, using existing border, spacing, and muted text tokens. Flexible main content keeps it at the bottom on short pages; the footer itself is not a focus stop.

## Components and motion

- Prefer native HTML elements and the shared `Button` component in `src/components/ui/button.tsx` for consistent interactive styling.
- Use `ButtonLink` for navigation presented as a button and `Button` for an action; keep ordinary site navigation as links.
- Form controls in `src/components/ui/` preserve native props. Use `Field` to associate a label, help text, and error with its nested control; use `FieldGroup` with a legend for related choices.
- Compose cards from their header, title, description, content, and footer parts. Choose a card title heading that follows the page's heading hierarchy.
- Alerts are static by default. Add `role="status"` or `role="alert"` when an updated message needs a live announcement. Disclosures use native `details` and `summary` elements.
- `DropdownMenu` groups actions and links using a native button and popover. Its nonmodal menu leaves page scrolling available, follows its trigger on scroll/resize, flips upward when needed, and constrains its width and height to the viewport. Items use shared surface, border, text, and focus tokens in both themes; opening and closing introduce no motion.
- Menu keyboard behavior: Enter/Space or Arrow Down opens at the first enabled item; Arrow Up opens at the last. Arrows wrap, Home/End jump, and typing matches item labels. Disabled items remain visible but cannot activate and are skipped by navigation. Escape and selection return focus to the trigger; Tab/Shift+Tab close and continue from the trigger in page order. Clicking or focusing outside dismisses the menu without stealing focus from the destination.
- Keep form choices in the native `Select`. Dropdown menus support single-level commands and links, not nested menus, selection widgets, or arbitrary interactive content.
- Keep interactive states distinguishable: hover, focus-visible, active, disabled, and invalid where applicable.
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
