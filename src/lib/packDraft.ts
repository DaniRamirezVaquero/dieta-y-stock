import { MEAL_LABEL } from '@/lib/dietLabels'
import { parseDecimal } from '@/lib/nutrition'
import type { ProposedPack } from '@/lib/packProposal'
import type { StockPackInput } from '@/lib/stock'

// Borrador de los paquetes de una compra de la carnicería (fase 54, parte B): lo que propone el plan, con el peso que
// la persona escribe al pesar. El paquete «sin comida» (`proposal` nulo) es el de restos.
export type DraftPack = {
  key: string
  proposal: ProposedPack | null
  // Peso tal como está en el campo.
  grams: string
  // Etiqueta de un paquete sin comida (el de restos).
  label: string
}

// Lo que sobra de menos es error de pesada: va al último paquete.
const SPARE_NOISE_G = 1
// Hasta esta parte de lo ya repartido, lo que sobra se puede repartir sin que los paquetes engorden demasiado.
export const SPREAD_SHARE = 0.25
export const SPARE_LABEL = 'Restos'
const FREE_PREFIX = 'free-'

const round2 = (value: number): number => Math.round(value * 100) / 100
const WEEKDAY_DAY = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })

export const draftFromProposal = (packs: ProposedPack[]): DraftPack[] =>
  packs.map((proposal, index) => ({ key: `pack-${index}`, proposal, grams: String(proposal.grams), label: '' }))

// Peso escrito, o null si no vale (vacío, 0 o negativo).
export function gramsOf(draft: DraftPack): number | null {
  const value = parseDecimal(draft.grams)
  return value !== null && value > 0 ? round2(value) : null
}

// Pesado distinto de lo propuesto (un paquete sin comida no propone nada).
export const isChanged = (draft: DraftPack): boolean => draft.proposal !== null && gramsOf(draft) !== draft.proposal.grams

export const packedGrams = (drafts: DraftPack[]): number => round2(drafts.reduce((sum, draft) => sum + (gramsOf(draft) ?? 0), 0))

// Gramos comprados que no están en ningún paquete (negativo si los paquetes pesan más).
export const spareGrams = (drafts: DraftPack[], bought: number): number => round2(bought - packedGrams(drafts))

export const hasInvalidWeight = (drafts: DraftPack[]): boolean => drafts.some((draft) => gramsOf(draft) === null)

// Se puede guardar: todos con peso y la suma no pasa de lo comprado.
export const packsAreValid = (drafts: DraftPack[], bought: number): boolean => !hasInvalidWeight(drafts) && spareGrams(drafts, bought) >= 0

export const setGrams = (drafts: DraftPack[], key: string, grams: string): DraftPack[] =>
  drafts.map((draft) => (draft.key === key ? { ...draft, grams } : draft))

export const resetGrams = (drafts: DraftPack[], key: string): DraftPack[] =>
  drafts.map((draft) => (draft.key === key && draft.proposal ? { ...draft, grams: String(draft.proposal.grams) } : draft))

export const removeDraft = (drafts: DraftPack[], key: string): DraftPack[] => drafts.filter((draft) => draft.key !== key)

// Qué pasa con lo que sobra (issue 420), un solo mecanismo y siempre a la vista: poco → se pregunta («Repartirlos» o
// «Paquete de restos»); demasiado para repartirlo → paquete «Restos» directamente. Con un peso sin escribir, o de más,
// no se dice nada. Con un «Restos» ya guardado siempre se pregunta: engordarlo solo pisaría el peso que se escribe.
export type Spare = { kind: 'none' } | { kind: 'ask'; grams: number } | { kind: 'pack'; grams: number }

export function spareOf(drafts: DraftPack[], bought: number): Spare {
  const grams = spareGrams(drafts, bought)
  if (drafts.length === 0 || hasInvalidWeight(drafts) || grams < SPARE_NOISE_G) return { kind: 'none' }
  return { kind: drafts.some(isSparePack) || grams <= SPREAD_SHARE * packedGrams(drafts) ? 'ask' : 'pack', grams }
}

export const isSparePack = (draft: DraftPack): boolean => draft.proposal === null && draft.label === SPARE_LABEL

// Todo lo que sobra, a un paquete «Restos»: al que ya haya o a uno nuevo.
export function addSparePack(drafts: DraftPack[], bought: number): DraftPack[] {
  const spare = spareGrams(drafts, bought)
  if (spare <= 0) return drafts
  const existing = drafts.find(isSparePack)
  if (existing) return setGrams(drafts, existing.key, String(round2((gramsOf(existing) ?? 0) + spare)))
  const last = drafts.reduce((max, draft) => (draft.key.startsWith(FREE_PREFIX) ? Math.max(max, Number(draft.key.slice(FREE_PREFIX.length))) : max), 0)
  return [...drafts, { key: `${FREE_PREFIX}${last + 1}`, proposal: null, grams: String(spare), label: SPARE_LABEL }]
}

// Reparte lo que sobra en proporción al peso de cada paquete (sin contar el de restos), en gramos enteros; el pico va al
// último.
export function spreadSpare(drafts: DraftPack[], bought: number): DraftPack[] {
  const spare = spareGrams(drafts, bought)
  const others = drafts.filter((draft) => !isSparePack(draft))
  const targets = others.length > 0 ? others : drafts
  const packed = packedGrams(targets)
  if (spare <= 0 || packed <= 0) return drafts
  let left = spare
  return drafts.map((draft) => {
    if (!targets.includes(draft)) return draft
    const grams = gramsOf(draft) ?? 0
    const extra = draft === targets[targets.length - 1] ? left : Math.min(left, Math.round((spare * grams) / packed))
    left = round2(left - extra)
    return { ...draft, grams: String(round2(grams + extra)) }
  })
}

// Los paquetes que se ven: con demasiado de sobra, «Restos» ya sale hecho.
export const visibleDrafts = (drafts: DraftPack[], bought: number): DraftPack[] =>
  spareOf(drafts, bought).kind === 'pack' ? addSparePack(drafts, bought) : drafts

// Los que se guardan: sin contestar, lo que sobra va a su paquete de restos; un gramo suelto, al último.
export function draftsToSave(drafts: DraftPack[], bought: number): DraftPack[] {
  if (drafts.length === 0 || hasInvalidWeight(drafts)) return drafts
  return spareOf(drafts, bought).kind === 'none' ? spreadSpareToLast(drafts, bought) : addSparePack(drafts, bought)
}

function spreadSpareToLast(drafts: DraftPack[], bought: number): DraftPack[] {
  const spare = spareGrams(drafts, bought)
  const last = drafts[drafts.length - 1]
  return spare > 0 ? setGrams(drafts, last.key, String(round2((gramsOf(last) ?? 0) + spare))) : drafts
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

// «5 paquetes (nº 3–7) · confirma los pesos» o «… · 1 pesado distinto».
export function packsSummary(drafts: DraftPack[], numbers: number[]): string {
  const count = drafts.length
  const head = `${count} ${count === 1 ? 'paquete' : 'paquetes'} (nº ${numberRanges(numbers)})`
  const changed = drafts.filter(isChanged).length
  if (changed === 0) return `${head} · confirma los pesos`
  return `${head} · ${changed} ${changed === 1 ? 'pesado distinto' : 'pesados distintos'}`
}

// «mar 22».
export const dayText = (iso: string): string => WEEKDAY_DAY.format(new Date(`${iso}T00:00:00Z`)).replace(/[.,]/g, '')

// «Almuerzo · mar 22».
export const mealText = (proposal: Pick<ProposedPack, 'meal' | 'mealDate'>): string => `${MEAL_LABEL[proposal.meal]} · ${dayText(proposal.mealDate)}`

// Lo que se manda a `add_stock`. Un paquete sin comida viaja sin fecha ni comida y con su etiqueta como corte.
export function toPackInputs(drafts: DraftPack[]): StockPackInput[] {
  return drafts.map((draft) => ({
    grams: gramsOf(draft) ?? 0,
    mealDate: draft.proposal?.mealDate ?? null,
    meal: draft.proposal?.meal ?? null,
    cut: draft.proposal ? draft.proposal.cut : draft.label || null,
  }))
}
