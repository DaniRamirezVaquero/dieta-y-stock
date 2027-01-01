import { MEAL_LABEL } from '@/lib/dietLabels'
import type { ProposedPack } from '@/lib/packProposal'
import type { StockPackInput } from '@/lib/stock'

// Borrador de los paquetes de una compra de la carnicería (fase 54 y issue 287): lo que propone el plan, con el peso
// que la persona deja al pesar. Lo comprado que no va a ningún paquete es el sobrante: no se guarda como borrador, se
// calcula. Así paquetes + sobrante = total siempre.
export type DraftPack = {
  key: string
  proposal: ProposedPack
  // 0 = no se guarda paquete de esa comida.
  grams: number
}

// Lo que se guarda: un paquete por comida y, sin comida, el de sobrante.
export type SavedPack = { grams: number; proposal: ProposedPack | null }

// Gramos que llevaba cada paquete antes de recortarlo por bajar el total.
export type Trimmed = Readonly<Record<string, number>>

// Por debajo es error de pesada: va al último paquete.
const SPARE_NOISE_G = 1
// Hasta esta parte de lo ya repartido, lo que sobra se puede repartir sin que los paquetes engorden demasiado.
export const SPREAD_SHARE = 0.25
export const SPARE_LABEL = 'Sobrante'
export const MAX_TOTAL_G = 100000

const round2 = (value: number): number => Math.round(value * 100) / 100
const WEEKDAY_DAY = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })
const WEEKDAY = new Intl.DateTimeFormat('es-ES', { weekday: 'long', timeZone: 'UTC' })

export const draftFromProposal = (packs: ProposedPack[]): DraftPack[] =>
  packs.map((proposal, index) => ({ key: `pack-${index}`, proposal, grams: proposal.grams }))

export const packedGrams = (drafts: DraftPack[]): number => round2(drafts.reduce((sum, draft) => sum + draft.grams, 0))

export const spareGrams = (drafts: DraftPack[], total: number): number => Math.max(0, round2(total - packedGrams(drafts)))

// Pone un paquete: nunca sube más de lo que queda en el sobrante (no quita a otras comidas).
export function setPack(drafts: DraftPack[], key: string, want: number, total: number): { drafts: DraftPack[]; capped: boolean } {
  const pack = drafts.find((draft) => draft.key === key)
  if (!pack) return { drafts, capped: false }
  const cap = round2(pack.grams + spareGrams(drafts, total))
  const grams = Math.max(0, Math.min(cap, round2(want)))
  return { drafts: drafts.map((draft) => (draft === pack ? { ...draft, grams } : draft)), capped: want > cap }
}

// Ajusta los paquetes a un total: si el sobrante no llega, recorta desde el último hacia atrás. `trimmed` dice lo que
// tenía cada uno de los recortados. Subir el total no toca ningún paquete.
export function fitTotal(drafts: DraftPack[], total: number): { drafts: DraftPack[]; trimmed: Record<string, number> } {
  const next = [...drafts]
  const trimmed: Record<string, number> = {}
  let over = round2(packedGrams(drafts) - total)
  for (let index = next.length - 1; index >= 0 && over > 0; index -= 1) {
    const cut = Math.min(next[index].grams, over)
    if (cut <= 0) continue
    trimmed[next[index].key] = next[index].grams
    next[index] = { ...next[index], grams: round2(next[index].grams - cut) }
    over = round2(over - cut)
  }
  return { drafts: over > 0 || Object.keys(trimmed).length === 0 ? drafts : next, trimmed }
}

// Se ofrece repartir lo que sobra: es poco y hay algún paquete.
export function canSpread(drafts: DraftPack[], total: number): boolean {
  const spare = spareGrams(drafts, total)
  return spare >= SPARE_NOISE_G && spare <= SPREAD_SHARE * packedGrams(drafts)
}

// Reparte el sobrante en proporción al peso de cada paquete (los de 0 no cuentan), en gramos enteros; el pico, al último.
export function spreadSpare(drafts: DraftPack[], total: number): DraftPack[] {
  const spare = spareGrams(drafts, total)
  const packed = packedGrams(drafts)
  const last = drafts.findLast((draft) => draft.grams > 0)
  if (spare <= 0 || !last) return drafts
  let left = spare
  return drafts.map((draft) => {
    if (draft.grams <= 0) return draft
    const extra = draft === last ? left : Math.min(left, Math.round((spare * draft.grams) / packed))
    left = round2(left - extra)
    return { ...draft, grams: round2(draft.grams + extra) }
  })
}

// Lo que se guarda: los paquetes con peso y, con lo que sobre, el de sobrante. Un pico de menos de 1 g va al último.
export function draftsToSave(drafts: DraftPack[], total: number): SavedPack[] {
  const packs: SavedPack[] = drafts.filter((draft) => draft.grams > 0).map(({ grams, proposal }) => ({ grams, proposal }))
  const spare = spareGrams(drafts, total)
  if (spare <= 0) return packs
  const last = packs.at(-1)
  if (spare < SPARE_NOISE_G && last) return [...packs.slice(0, -1), { ...last, grams: round2(last.grams + spare) }]
  return [...packs, { grams: spare, proposal: null }]
}

// Los `count` números más bajos libres entre los que ya tienen los envases del congelador: el mismo reparto que hace
// `add_stock`, para que el número que se ve sea el que se guarda.
export function freeNumbers(used: Iterable<number>, count: number): number[] {
  const taken = new Set(used)
  const numbers: number[] = []
  for (let candidate = 1; numbers.length < count; candidate += 1) if (!taken.has(candidate)) numbers.push(candidate)
  return numbers
}

// «3–7», «2–3, 5»: números agrupados en tramos.
export function numberRanges(numbers: number[]): string {
  const ranges: string[] = []
  for (let start = 0; start < numbers.length; ) {
    let end = start
    while (numbers[end + 1] === numbers[end] + 1) end += 1
    ranges.push(end === start ? String(numbers[start]) : `${numbers[start]}–${numbers[end]}`)
    start = end + 1
  }
  return ranges.join(', ')
}

// «2 paquetes y sobrante (nº 3–5)»; con todo a 0, «Todo es sobrante». `numbers`, los de lo que se va a guardar.
export function packsSummary(drafts: DraftPack[], total: number, numbers: number[]): string {
  const count = drafts.filter((draft) => draft.grams > 0).length
  const spare = spareGrams(drafts, total) >= SPARE_NOISE_G
  const head =
    count === 0 ? 'Todo es sobrante' : `${count} ${count === 1 ? 'paquete' : 'paquetes'}${spare ? ' y sobrante' : ''}`
  return numbers.length > 0 ? `${head} (nº ${numberRanges(numbers)})` : head
}

// «mar 22».
export const dayText = (iso: string): string => WEEKDAY_DAY.format(new Date(`${iso}T00:00:00Z`)).replace(/[.,]/g, '')

// «viernes».
export const weekdayText = (iso: string): string => WEEKDAY.format(new Date(`${iso}T00:00:00Z`))

// «Almuerzo · mar 22».
export const mealText = (proposal: Pick<ProposedPack, 'meal' | 'mealDate'>): string => `${MEAL_LABEL[proposal.meal]} · ${dayText(proposal.mealDate)}`

// Lo que se manda a `add_stock`. El de sobrante viaja sin fecha ni comida y con su etiqueta como corte.
export function toPackInputs(packs: SavedPack[]): StockPackInput[] {
  return packs.map(({ grams, proposal }) => ({
    grams,
    mealDate: proposal?.mealDate ?? null,
    meal: proposal?.meal ?? null,
    cut: proposal ? proposal.cut : SPARE_LABEL,
  }))
}
