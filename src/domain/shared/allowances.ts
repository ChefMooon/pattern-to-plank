export type Allowances = {
  kerfUm: number
  jointingUm: number
  flatteningUm: number
  endTrimUm: number
  offsetUm: number
}

export const DEFAULT_ALLOWANCES: Readonly<Allowances> = {
  kerfUm: 3_175,
  jointingUm: 1_588,
  flatteningUm: 3_175,
  endTrimUm: 25_400,
  offsetUm: 0,
}

/** `end` is end grain, which is not supported yet. */
type AllowanceInfo = { label: string; appliesTo: readonly ('face' | 'edge' | 'end')[] }

export const ALLOWANCE_INFO: Readonly<Record<keyof Allowances, AllowanceInfo>> = {
  kerfUm: { label: 'Saw kerf', appliesTo: ['face', 'edge', 'end'] },
  jointingUm: { label: 'Jointing allowance', appliesTo: ['face', 'edge', 'end'] },
  flatteningUm: { label: 'Flattening allowance', appliesTo: ['face', 'edge', 'end'] },
  endTrimUm: { label: 'End trim allowance', appliesTo: ['face', 'edge', 'end'] },
  offsetUm: { label: 'Offset allowance', appliesTo: ['end'] },
}
