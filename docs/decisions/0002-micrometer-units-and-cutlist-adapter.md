# Micrometer Units and the Cutlist Adapter

**Status:** Accepted

## Context

Boards are entered in inches or millimetres, and a fit must not depend on
rounding error or on which unit is on screen. Stock layouts come from
`@chefmooon/cutlist-core`, which packs rectangles, takes its trim off all four
edges of the stock, and will not buy stock that has no positive price. Stock
prices are optional here.

## Decision

Stored lengths are integer micrometers (um), with 25,400 um to the inch.
Display rounding and switching units never change them. Floating-point inches or
millimetres as the stored form are ruled out.

Fits are judged in integer eighths of a um, where 1/64" is a whole number
(`toEighthUm` in `src/domain/shared/units.ts`). A stored value within 0.5 um of a
multiple of 1/64" is read as exactly that multiple; any other value is used as
stored. Each value is converted before sizes are added, and fit comparisons have
no tolerance.

`src/domain/cutting-board/cutlist-adapter.ts` builds one sheet problem per
species and milled thickness, in eighths of a um, and returns results in um. A
stock board is planed to one thickness before it is cut, and in edge grain that
thickness is a strip's finished width plus jointing, so strips of different
widths take different boards unless their widths nearly match:

- A part's length is the finished length plus end trim.
- A part's width is the rip width: the strip's finished width plus jointing in
  face grain, or the board's finished thickness plus flattening in edge grain.
  The other of those two sums is the stock thickness the strip needs, which
  `validation.ts` checks itself and the adapter groups the strips by.
- Part ids sort widest first, because the package places parts of one length in
  id order and this order usually needs the fewest boards. It is not always the
  minimum: a tight fit can still take one board more.
- Saw kerf is `SheetProblem.kerf`.
- `SheetProblem.trim` is 0. Passing end trim there would also take it off the
  stock width.
- Every part has `grainLocked: true`, so no strip is rotated across the grain.
- The offset allowance is not used.

Strips whose required thicknesses differ by no more than 0.05 mm (50 um) can
share a board, which is planed to the thickest of them; jointing removes the
difference (owner decision, 2026-12-25). Boards are taken from the thickest
strip down, and each serves only the strips within 0.05 mm of its own
thickness, so the tolerance does not chain: 31.7 mm, 1 1/4" (31.75 mm) and
31.8 mm strips take two boards. The recipe lists each strip at its board's
thickness. The tolerance only groups strips; checks against the stock size have
none.

Stock with no price, or a price of 0, is given a synthetic price in proportion
to its face area (its area in square inches, rounded, at least 1) so that the
package will lay it out. The adapter removes the plan cost and reports a null
estimate for that species, so the synthetic figure is never shown.

## Consequences

Exact inch fits stay exact although some 1/64" sizes are not whole micrometers.
Sizes returned by the adapter can be fractions of a um, in steps of 0.125.
Anything that compares sizes for fit must use the eighth-um values, not the
rounded um fields. Cost estimates cover priced stock only. A change to how
`cutlist-core` treats trim, grain or price must be rechecked against the adapter.
