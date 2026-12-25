# Static Updates Content Pipeline

**Status:** Accepted

## Context

The app publishes its changelog and longer posts on `/updates`. It is a static
site with no account and no runtime server. The project already keeps its
changes in the root `CHANGELOG.md`, and an unfinished post must not reach the
published files.

## Decision

The root `CHANGELOG.md` is the only changelog source. Each post is one Markdown
file, `content/posts/<slug>.md`, with a flat frontmatter header. A file there
needs no code change to appear.

A Vite plugin (`vite-plugins/updates-content.ts`) reads both at build and dev
time and serves them as the virtual module `virtual:updates-content`. It
validates the content, so an invalid file fails the build. A production build
leaves posts with `draft: true` out of the module, so their slugs and text are
not in `dist/`. The dev server includes them and marks them as drafts.

The plugin parses a limited Markdown subset into a typed syntax tree at build
time, and React renders that tree as elements. There is no runtime Markdown
dependency and no `dangerouslySetInnerHTML`. Raw HTML is shown as text, and
unsupported constructs and disallowed link URLs fail validation.

A runtime Markdown library, a second changelog file, `import.meta.glob` (which
would bundle draft files into `dist/`) and a headless CMS or backend are ruled
out.

## Consequences

Publishing needs a new build and deployment. New Markdown syntax needs work in
the parser and the renderer, and authors are limited to the supported subset
listed in the README. An entry in `CHANGELOG.md` that uses unsupported syntax
fails the build. All published posts are part of the app's JavaScript, so it
grows with every post.

The parsers in `src/domain/updates/` run in both Node and the browser type
checks, so they stay free of Node, React and path aliases.
