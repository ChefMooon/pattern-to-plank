# Changelog

All notable changes to this project are documented here.
Format based on [Keep a Changelog](https://keepachangelog.com/).

## [Unreleased]

### Added

- Set up the Pattern to Plank project: a client-rendered React app with an About page and light and dark themes.
- Cutting board designer on the home page for face-grain and edge-grain strip boards: drag strips to reorder and resize them with a mouse or touch, edit by keyboard, type exact sizes in inches or millimetres, and undo a drag in one step.
- Visible, editable saw kerf, jointing, flattening and end trim allowances, and one lumber stock size per species with an optional price.
- Buildability checks that say why a board cannot be built and withhold its build plan until it is fixed.
- A printable Recipe page with the strip list, material needed, stock layouts and build steps.
- Three example boards and a blank start, with several designs saved on the device that can be renamed, duplicated, deleted, exported and imported as JSON.
- Open tabs share saved designs, so saving in one tab keeps the designs added or changed in another.
- Saved data that is damaged or made by a newer version is left untouched, with a backup download and a confirmed reset.
- An Updates page with the changelog, read from `CHANGELOG.md`, and posts written as local Markdown files, each with its own page. Draft posts are left out of production builds.
- First open previews the shop recipe from the sample board.
- Symmetry menu (`Mirror around center strip`, `Mirror & double`, and `Reverse order`) with disabled reasons and 100-strip and board-width limits.
- Inline board rename (`Rename board` button with Enter or blur to commit and Escape to cancel).
- Desktop thin-strip display mode with a 10px minimum strip height, hidden width scale, to-scale miniature in the summary bar, and hover details on strips under 12px.
- Quick species swatch picker with 8 native radio swatches in a 4×2 grid on desktop and tablet, and a color swatch beside the species selector on phones.
- Size-limit hints for Strip Width and face-grain Finished thickness based on available stock.
- `Home`/`End` and `Alt+Home`/`Alt+End` keyboard shortcuts for selecting or moving to the first and last strip.
- Collapsible safety warning notice (`short-piece` and `narrow-rip` warnings) in the designer.
- `Open Lumber stock` action button directly inside stock-related build error alerts.
- Per-species board count, board-feet, and estimated cost lines in Lumber stock.
- `Board and stock settings` jump button in the summary bar at narrow widths (`max-width: 40rem`) to scroll straight to board and stock settings.
- On-demand lazy 3D board preview behind the toolbar's `2D | 3D` view toggle, with camera preset buttons (`3/4 Bench`, `Top`, `End`, `Side`, `Reset`), keyboard orbit/zoom/view shortcuts, procedural wood grain materials, WebGL-unavailable and offline chunk fallbacks with a static axonometric SVG, and print-safe SVG output.

### Changed

- Adopted the Bench Slate visual design for the light and dark themes. Printed pages are black on white in either theme.
- The header links home from the app name and stays within two rows on a phone. The obsolete template component showcase and its /components route were removed.
- On touch screens every strip on the board is tall enough for a finger, next to a small picture of the board to scale. On a phone the selected strip's controls stay at the bottom of the screen; on tablets and phones held sideways they sit beside the board.
- Buttons, links and fields are about 44px on touch screens, and dragging a strip to the edge of the screen scrolls the board.
- `Add strip` now inserts a copy of the selected strip immediately after it (or a maple strip at position 1 on an empty board).
- Live-region announcements report buildability blocking reasons and newly introduced problems without repeating on width steps.
- The persistent summary bar keeps board dimensions, strip/board counts, miniature, and estimated cost visible even when a board is not yet buildable.
- On phones, the toolbar reorganizes into two 44px control rows with icon-only actions and `Edge`/`Face` grain labels.
- Uneven boards on phones collapse the blank width-ruler gutter and move the total width above the length ruler with a `wide` suffix.
- On narrow touch screens, the strip resize handle sits inside the board's right edge, and touch-interactive controls use transparent tap highlights.
- The recipe's tables fit a phone without sideways scrolling.
- Stock layout drawings fill the width of their card and of the printed page, and printed offcut hatching is lighter than the cut lines.
- Starter boards show a to-scale picture of their strips.
- First open explains the app, offers inches or millimetres before starting, and imports a design file directly.
- The starting unit toggle now has a visible "Units" label, starts in inches (no hidden mixed state), and switches the unsaved sample preview and Recipe page between the native inch and millimetre sample boards without announcing anything when pressing the active unit.
- Renamed the "Metric Butcher Block" example board to "Walnut & Maple Butcher Block" so it reads accurately in either unit.
- Standardized the import button label on the welcome screen and Designs dialog to "Import design (.p2p.json)".
- On the welcome screen, grouped the four milling and saw allowances into one full-width row, framed the preview drawing with the total lumber board count from the plan, moved the swipe hint between the caption and the drawing, and added a right-edge scroll cue on stock layout drawings when more of the board lies off-screen (shared with the Recipe page).
- Tightened spacing on the welcome screen and non-workspace pages so the allowances row sits above the fold on desktop and short pages keep breathing room on small phones. Narrow starter cards keep their launch arrow with top-aligned thumbnails, stack the secondary actions full-width, and step lead copy down to `1rem` on phones.
- The Recipe page says when it is showing a sample.
- New strip-board app icon and share metadata.
- Clearer footer and About page.

### Fixed

- A blank board in millimetres starts at 400 mm long, 25 mm thick, with one 50 mm strip.
- Edge-grain recipes no longer put strips of different widths on one stock board. Each stock board is now planed to one thickness, shown on its drawing and in a "Thickness to mill" table, so a board with mixed widths in one species can need more lumber than before. Widths within 0.05 mm of each other share a board planed to the thicker size.
- Recipes with several strip widths of one species on a board often need fewer stock boards, because the widest strips are now laid out first.
- Screen readers announce an action again when it repeats, and say when an edit makes the board unbuildable or buildable again.
- Escape in a size or price field goes back to the stored value.
- Dialogs keep collapsible sections in the Tab order.
- A new page opens at its top instead of keeping the last page's scroll position, and keyboard focus moves to it.
- A design file with an extreme board length no longer freezes the page.
- Starting a board from the welcome view opens the designer at the top immediately with no scroll slide.
- Sharper cutting board tab icon at 16px and 32px in light and dark themes.
