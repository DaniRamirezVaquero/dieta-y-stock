// «Elige tus opciones» parte de lo que ya se ha elegido en «Plan» (de hoy en adelante): se pre-marca y, si el borrador
// deja fuera una opción elegida para algún día, se avisa antes de guardar. Lógica pura sobre dietChoices.
import { lightSlots, mainGroups, mainSlots, offeredOptions, type ChoiceDraft } from '@/lib/dietChoices'
import { withDefaults, type ChoiceMatch } from '@/lib/dietChoicesMatch'
import { findOption, LIGHT_MEALS } from '@/lib/dietOptions'
import type { Diet, DietSlot } from '@/lib/diets'

// Una elección de «Plan», de la casa o de una persona.
export type PlannedChoice = { date: string; optionId: string; personal: boolean }

export type PlanStart = {
  base: ChoiceDraft
  // La coincidencia con la dieta anterior, sin las comidas en las que manda «Plan».
  match: ChoiceMatch | null
  planSlots: Set<string>
}

const choosableSlots = (diet: Diet): DietSlot[] =>
  [...lightSlots(diet).flatMap((section) => section.slots), ...mainSlots(diet)].map(({ slot }) => slot)

// Las elecciones de ese bloque, de la más cercana a la más lejana; el mismo día, primero la de la casa.
function choicesOf(slot: DietSlot, choices: PlannedChoice[]): PlannedChoice[] {
  const offered = offeredOptions(slot)
  return choices
    .flatMap((choice) => {
      const option = findOption(offered, choice.optionId)
      return option ? [{ ...choice, optionId: option.id }] : []
    })
    .sort((a, b) => a.date.localeCompare(b.date) || Number(a.personal) - Number(b.personal))
}

function withoutSlots(match: ChoiceMatch | null, slots: Set<string>, base: ChoiceDraft): ChoiceMatch | null {
  if (!match) return null
  const origins = Object.fromEntries(Object.entries(match.origins).filter(([id]) => !slots.has(id)))
  const total = Object.keys(origins).length
  if (total === 0) return null
  const matched = Object.values(origins).filter((origin) => origin === 'previous').length
  return { draft: base, origins, total, matched }
}

export function startFromPlan(diet: Diet, start: ChoiceDraft, match: ChoiceMatch | null, choices: PlannedChoice[]): PlanStart {
  const options = { ...start.options }
  const planSlots = new Set<string>()
  for (const slot of choosableSlots(diet)) {
    const planned = choicesOf(slot, choices)
    if (LIGHT_MEALS.includes(slot.meal)) {
      // Se turnan las marcadas: basta con que no falte ninguna de las elegidas.
      for (const { optionId } of planned) {
        if (options[optionId]) continue
        options[optionId] = true
        planSlots.add(slot.id)
      }
      continue
    }
    // Las propias van con casillas y conservan su marca: aquí solo se decide entre las de la dieta.
    const radio = mainGroups(slot).radio
    const house = planned.find((choice) => !choice.personal && radio.some((option) => option.id === choice.optionId))
    if (!house) continue
    const unchosen = radio.filter((option) => option.selected).length !== 1
    if (!unchosen && options[house.optionId]) continue
    radio.forEach((option) => (options[option.id] = option.id === house.optionId))
    planSlots.add(slot.id)
  }
  const base = { ...start, options }
  return { base, match: withoutSlots(match, planSlots, base), planSlots }
}

export type DroppedChoice = { name: string; dates: string[] }

// Lo elegido en «Plan» para algún día que, tal como está el borrador, dejaría de ofrecerse al guardar.
export function droppedChoices(diet: Diet, draft: ChoiceDraft, slot: DietSlot, choices: PlannedChoice[]): DroppedChoice[] {
  const planned = choicesOf(slot, choices)
  if (planned.length === 0) return []
  const kept = withDefaults(diet, draft).options
  return offeredOptions(slot).flatMap((option) => {
    if (kept[option.id]) return []
    const dates = [...new Set(planned.filter((choice) => choice.optionId === option.id).map((choice) => choice.date))]
    return dates.length > 0 ? [{ name: option.name, dates }] : []
  })
}
