// Built-in hardwoods. The colors are species data, not theme tokens; each text color is AA on its fill.

export type Species = {
  id: string
  name: string
  color: string
  textColor: string
}

export const SPECIES = [
  { id: 'walnut', name: 'Black Walnut', color: '#583d2d', textColor: '#faf5ee' },
  { id: 'maple', name: 'Hard Maple', color: '#e5d2b2', textColor: '#261e14' },
  { id: 'cherry', name: 'American Cherry', color: '#a25838', textColor: '#faf5ee' },
  { id: 'white-oak', name: 'White Oak', color: '#cbb084', textColor: '#261e14' },
  { id: 'purpleheart', name: 'Purpleheart', color: '#61334c', textColor: '#faf5ee' },
  { id: 'padauk', name: 'Padauk', color: '#993b24', textColor: '#faf5ee' },
  { id: 'wenge', name: 'Wenge', color: '#382c25', textColor: '#faf5ee' },
  { id: 'white-ash', name: 'White Ash', color: '#dfd2b8', textColor: '#261e14' },
] as const satisfies readonly Species[]

export type SpeciesId = (typeof SPECIES)[number]['id']

/** The lumber board bought for a species. */
export type SpeciesStock = {
  lengthUm: number
  widthUm: number
  thicknessUm: number
  /** Price per board. Null or 0 means unpriced. */
  priceCents: number | null
}

/** 6" x 48" x 1 1/2", unpriced. */
export const DEFAULT_STOCK: Readonly<SpeciesStock> = {
  lengthUm: 1_219_200,
  widthUm: 152_400,
  thicknessUm: 38_100,
  priceCents: null,
}

/** Falls back to the id for a species the catalog does not know. */
export function speciesName(id: string): string {
  return SPECIES.find((species) => species.id === id)?.name ?? id
}
