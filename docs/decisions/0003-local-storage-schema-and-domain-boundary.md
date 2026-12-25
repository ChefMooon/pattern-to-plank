# Local Storage Schema and Domain Boundary

**Status:** Accepted

## Context

The app has no account and no runtime server, so saved designs exist only on the
device. A later version, a damaged value or a second tab must not silently
destroy them. Other project types may follow cutting boards.

## Decision

Designs are saved in `localStorage` under `pattern-to-plank-designs-v1` as
`{ schemaVersion: 1, activeDesignId, designs }`. An exported file holds one
design as `{ format: 'pattern-to-plank-design', schemaVersion: 1, exportedAt,
design }`. An import that is invalid or from a newer version is rejected. An
imported design never replaces a saved one; a taken id gets a new one.

Data that is damaged, has invalid values or has a higher `schemaVersion` is not
written over. Every save reads the stored value first and refuses if it cannot
be read. An app opened on such data says so and can run a temporary, unsaved
session. The editor offers a backup download of the stored text and a reset.
The reset needs confirmation, removes the key only if the data is still
unreadable, and then saves the designs made in the temporary session.

Each save applies this tab's changes, by design id, to the library as it is on
the device now, so designs saved by other tabs are kept. A `storage` event
listener takes in other tabs' writes; a newer version of the open design
replaces it and its undo history, after any drag in progress. When two tabs edit
the same design, the last write wins. A design deleted elsewhere stays open and
is saved again by its next change.

Code is split by folder, without a plugin system or project-type registry:

- `src/domain/shared/` holds units, species and stock, allowances, ids and
  storage.
- `src/domain/cutting-board/` holds cutting-board types, geometry, validation,
  the layout adapter, recipes, examples and undo history.
- `src/features/cutting-board/` holds the cutting-board UI.

IndexedDB and a plugin framework are ruled out for now.

## Consequences

A change to the stored shape needs a new schema version and a way to read
version 1; no migration code exists yet. One invalid design makes the whole
library unreadable. Saves are not locked across tabs, and there is no conflict
prompt. Storage is limited by the browser's `localStorage` quota, and a failed
save tells the user to export.

The split is not yet project-neutral: `shared/storage.ts` imports and validates
the cutting-board design type. A second project type must generalize the storage
module before it can save through it.
