// «Elige tus opciones» con la dieta anterior de referencia: cada comida con alternativa se pre-marca si la dieta
// anterior tenía el mismo plato u opción (por nombre) elegido. Lógica pura sobre dietChoices.
import {
  lightSlots,
  mainGroups,
  mainSlots,
  offeredOptions,
  validateDraft,
  type ChoiceDraft,
} from '@/lib/dietChoices'
import { LIGHT_MEALS } from '@/lib/dietOptions'
import type { Diet, DietOption, DietSlot } from '@/lib/diets'
import { normalizeSearch } from '@/lib/text'

export type SlotOrigin = 'previous' | 'new'
export type ChoiceMatch = {
  // El borrador con lo pre-marcado. En las comidas nuevas de almuerzo y cena no hay nada marcado (se elige o, al
  // guardar, queda la primera: `withDefaults`).
  draft: ChoiceDraft
  origins: Record<string, SlotOrigin>
  total: number
  matched: number
}

const nameKey = (name: string): string => normalizeSearch(name).replace(/\s+/g, ' ')
const ownerless = (option: DietOption): boolean => !option.own
const choosableSlots = (diet: Diet): DietSlot[] => [...lightSlots(diet).flatMap((section) => section.slots), ...mainSlots(diet)].map(({ slot }) => slot)

// Nombres de lo elegido en la dieta anterior para esa comida: los de su mismo bloque (misma semana y día) o, si la
// rotación ha cambiado y no hay bloque igual, los de toda esa comida.
function previousNames(previous: Diet, slot: DietSlot): Set<string> {
  const sameMeal = previous.slots.filter((candidate) => candidate.meal === slot.meal && !candidate.isFree)
  const sameDay = sameMeal.filter((candidate) => candidate.week === slot.week && candidate.weekday === slot.weekday)
  const chosen = (slots: DietSlot[]) =>
    slots.flatMap((candidate) => offeredOptions(candidate).filter((option) => ownerless(option) && option.selected).map((option) => nameKey(option.name)))
  const own = chosen(sameDay)
  return new Set(own.length > 0 ? own : chosen(sameMeal))
}

// La dieta guardada sin tocar: toda opción de la dieta está marcada (así sale de la importación).
export function isUntouched(diet: Diet): boolean {
  return choosableSlots(diet).every((slot) => offeredOptions(slot).filter(ownerless).every((option) => option.selected))
}

export function matchPreviousDiet(diet: Diet, previous: Diet | null, base: ChoiceDraft): ChoiceMatch | null {
  if (!previous) return null
  const slots = choosableSlots(diet)
  if (slots.length === 0) return null
  const options = { ...base.options }
  const origins: Record<string, SlotOrigin> = {}
  for (const slot of slots) {
    const names = previousNames(previous, slot)
    const own = offeredOptions(slot).filter(ownerless)
    const hits = own.filter((option) => names.has(nameKey(option.name)))
    if (hits.length === 0) {
      origins[slot.id] = 'new'
      if (!LIGHT_MEALS.includes(slot.meal)) mainGroups(slot).radio.forEach((option) => (options[option.id] = false))
      continue
    }
    origins[slot.id] = 'previous'
    if (LIGHT_MEALS.includes(slot.meal)) own.forEach((option) => (options[option.id] = hits.includes(option)))
    else mainGroups(slot).radio.forEach((option) => (options[option.id] = option.id === hits[0].id))
  }
  const matched = Object.values(origins).filter((origin) => origin === 'previous').length
  return { draft: { ...base, options }, origins, total: slots.length, matched }
}

// Lo que no se elige se queda con la primera opción de la dieta (almuerzo y cena). Desayuno, media mañana y merienda
// ya salen con todo marcado y no se tocan.
export function withDefaults(diet: Diet, draft: ChoiceDraft): ChoiceDraft {
  const options = { ...draft.options }
  for (const slot of mainSlots(diet).map((choice) => choice.slot)) {
    const { radio } = mainGroups(slot)
    if (radio.length > 0 && !radio.some((option) => options[option.id])) options[radio[0].id] = true
  }
  return { ...draft, options }
}

// El borrador listo para guardar tal cual: con lo pre-marcado y los valores por defecto. null si no es válido.
export function proposedDraft(diet: Diet, match: ChoiceMatch | null, base: ChoiceDraft): ChoiceDraft | null {
  const draft = withDefaults(diet, match?.draft ?? base)
  return validateDraft(diet, draft) === null ? draft : null
}

// Lo que dice una comida en pantalla: «Como en la dieta anterior» mientras siga igual que la propuesta; «Nueva · elige»
// mientras no se haya tocado; nada si ya la ha elegido la persona.
export function slotOrigin(match: ChoiceMatch | null, slot: DietSlot, draft: ChoiceDraft): SlotOrigin | null {
  const origin = match?.origins[slot.id]
  if (!match || !origin) return null
  const untouched = offeredOptions(slot).every((option) => (draft.options[option.id] === true) === (match.draft.options[option.id] === true))
  return untouched ? origin : null
}

export type MatchSummary = { total: number; matched: number; fresh: number }

// Cuántas comidas venían marcadas como en la dieta anterior (fijo) y cuántas nuevas quedan por elegir (baja al elegirlas).
export function matchSummary(match: ChoiceMatch, diet: Diet, draft: ChoiceDraft): MatchSummary {
  const fresh = choosableSlots(diet).filter((slot) => slotOrigin(match, slot, draft) === 'new').length
  return { total: match.total, matched: match.matched, fresh }
}
