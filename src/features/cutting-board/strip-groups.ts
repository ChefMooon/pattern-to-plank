import type { BoardRecipeResult } from '@/domain/cutting-board/recipe'
import { fromEighthUm } from '@/domain/shared/units'
import type { StripGroup } from './stock-layout-svg'

/** Letters the strip groups of each species, A onwards, in the order the layout lists them. */
export function stripGroups({ stockLayouts, stripList }: BoardRecipeResult): Map<string, StripGroup[]> {
  let next = 0
  return new Map(stockLayouts.map((layout) => [
    layout.speciesId,
    layout.parts.map((part) => ({
      partId: part.id,
      // At most one group per strip; past Z the letters run on into AA, AB and so on.
      letter: groupLetter(next++),
      widthUm: part.width,
      lengthUm: part.length!,
      numbers: stripList
        .filter((strip) =>
          strip.speciesId === layout.speciesId
          && strip.millThicknessUm === part.millThicknessUm
          && fromEighthUm(strip.exact.ripWidth) === part.width)
        .map((strip) => strip.number),
    })),
  ]))
}

function groupLetter(index: number): string {
  return (index >= 26 ? groupLetter(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + (index % 26))
}
