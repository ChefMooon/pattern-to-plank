# Record Architecture Decisions

**Status:** Accepted

## Context

The web template evolves across routing, components, styling, testing, build,
and deployment decisions. Future maintainers need durable records of choices
that are hard to reverse or likely to be reopened.

## Decision

This project records significant architecture decisions in
`docs/decisions/` using numbered Markdown ADRs. An accepted ADR records the
baseline decision; later decisions add a new ADR and update status where
supersession is required.

## Consequences

Architecture choices become easier to discover and review. Contributors must
add an ADR when a change establishes a lasting boundary or rules out an obvious
alternative. ADR maintenance adds a small documentation cost, but it prevents
important rationale from being lost.
