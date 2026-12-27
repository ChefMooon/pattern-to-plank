# Pattern to Plank Strategy

<!-- strategy: author-approved 2026-12-25 -->
Serves `VISION.md`. The vision decides what is allowed; this file decides what is wanted now.

## Current focus
Make it exist: design a face or edge grain board on screen and leave with a plan you can take to the shop.

## Bets

### Milestone 1: strips to a printed recipe
Serves: The board is the interface; The plan is honest.
Why now: nothing else in the app has value until one simple board can be designed and built from its plan.
Done when: the owner can start from an example or a blank board, drag strips to reorder and resize them, type exact sizes in inches or millimetres, save several named designs, and print a recipe with the strip list, material needed, build steps and a stock layout drawing.

### Prove Cutlist Core on narrow strips
Serves: Small on purpose; The plan is honest.
Why now: layout quality and speed with many narrow strips are untested, and the recipe depends on them.
Done when: tests with realistic boards show verified layouts at an acceptable speed, or the limits are written down before the recipe is built on them.

## Not now
- End grain by crosscutting, flipping and offsetting: milestone 2, after strips work.
- Offcut inventory and board suggestions: milestone 3. It is the main difference from other tools, but it needs a working design and recipe first.
- Build mode with interactive steps: follows the printed recipe.
- Sharing a design by link: allowed by the vision, wanted later.
- Other glue-ups such as coasters and trays: after cutting boards are good.

## Change triggers
- Cutlist Core cannot lay out narrow strips well or quickly enough.
- The owner builds a real board from a recipe and finds a number wrong or missing.
- Another free tool is found that already plans boards from offcuts.

## Current facts
- Milestone 1 is implemented for face-grain and edge-grain strip boards. The
  designer supports examples or a blank board, direct mouse, touch and keyboard
  editing, exact inches or millimetres, undo, and several named designs kept on
  the device. The printable recipe includes the strip list, materials, stock
  layouts, build steps and optional prices, and withholds the plan when the board
  is not buildable.
- Cutlist Core 0.1.1 is integrated. Each stock board is laid out at one milled
  thickness, wider strips are placed first, and strips within 0.05 mm can share
  a board planed to the thicker size.
- The Updates page renders the root changelog and local Markdown posts at
  build time. Draft posts are available in development and omitted from
  production builds.
- Polish P1-P5 is implemented: the Bench Slate light and dark themes, compact
  responsive shell, touch-sized controls, direct phone and tablet strip editing,
  responsive and printable recipe layouts, accessible focus and announcements,
  and guarded local saves are in place.
- The app is a static, account-free React SPA with no deployment target or
  release yet. End-grain design and offcut inventory or board suggestions have
  not been built.
