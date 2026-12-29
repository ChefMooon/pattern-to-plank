# 5. Lazy Three.js 3D board preview

**Status:** Accepted

## Context

The 2D `BoardCanvas` cannot show finished board thickness, face-grain versus
edge-grain side profiles, or alternating end-grain growth rings (Recipe Step 4),
nor upcoming Milestone 2+ end-grain blocks, edge profiles, and surface grooves.
At the same time, `VISION.md` refuses freeform 3D CAD modelling and the
application must avoid adding 3D bundle weight to first load or 2D-only
sessions.

## Decision

The 3D preview uses lazy-loaded vanilla `three` via named ES imports
(`React.lazy` triggered only on an explicit `2D → 3D` switch, adding `0 KB` to
the initial `/` load, with no React Three Fiber).

The viewport is driven strictly from the pure domain `Board3DLayout` descriptor
(`src/domain/cutting-board/board-3d-model.ts`). Rendering runs on demand at
`0 fps` idle via `invalidate()`, uses a `low-power` WebGL power preference
hint, caps `DPR <= 2`, generates `256×256` procedural `<canvas>` wood grain
textures with zero external image assets, calls deterministic `dispose()` on
geometry, materials, textures, controls, and renderer teardown, and falls back
to a static axonometric SVG (`BoardAxonometricSvg`) when offline or when WebGL
is unavailable.

Direct dimension and strip authoring stays in `StripInspector` and 2D
`BoardCanvas`; the 3D viewport is inspect-and-select only.

## Consequences

First load and 2D-only sessions incur `0 KB` of 3D code. Switching to `3D`
fetches a single ~148 KB gzipped async chunk (`board-3d-viewport`, tree-shaken
`three`) once per session. Keeping `Board3DLayout` as the domain seam prepares
Milestone 2+ end-grain blocks (`InstancedMesh`), chamfers/roundovers, and
juice grooves or finger grips without rewriting the viewer.

Alternatives ruled out:

- React Three Fiber (`@react-three/fiber` / `@react-three/drei`).
- Eager bundling or hover-prefetching `three` on `/`.
- Bundled photographic wood texture assets.
- Continuous `requestAnimationFrame` render loops.
- Freeform 3D CAD drag-modelling gizmos.
