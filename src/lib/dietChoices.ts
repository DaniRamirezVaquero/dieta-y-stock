// Borrador del paso «Elige tus opciones»: qué opciones se comen, el elegido de cada «o» y el café con leche.
// Es lógica pura: la pantalla lo edita y lo guarda de una vez con setDietChoices.
import { parseDecimal } from '@/lib/decimal'
import type { ImportDrink } from '@/lib/dietImport'
import { MEAL_LABEL, MEAL_ORDER, WEEKDAY_LABEL, type MealType, type RotationWeek } from '@/lib/dietLabels'
import { DEFAULT_MILK_G, isDrinkItem, LIGHT_MEALS } from '@/lib/dietOptions'
import type { Diet, DietChoicesInput, DietOption, DietSlot, ItemGroup, LatestDrink } from '@/lib/diets'
import { foodKey } from '@/lib/foodNames'
import type { Food } from '@/lib/foods'

export type DrinkDraft = {
  coffeeFoodId: string | null
  milkFoodId: string | null
  // Texto del campo «Por persona».
  milkGrams: string
}
export type ChoiceDraft = {
  options: Record<string, boolean> // optionId → marcada
  items: Record<string, string> // itemKey(optionId, grupo) → itemId elegido
  drink: DrinkDraft
}
export type SlotChoice = { slot: DietSlot; label: string }
// week null = las de todos los días. pending: comidas guardadas sin elegir (con más de una opción marcada).
export type WeekChoices = { week: RotationWeek | null; slots: SlotChoice[]; pending: number }
export type GroupChoice = { option: DietOption; group: ItemGroup; slotLabel: string }
// key: id del bloque o MILK_KEY, para llevar el foco a lo que falla.
export type DraftError = { key: string; message: string }

export const MILK_KEY = 'milk'
export const MIN_MILK_G = 1
export const MAX_MILK_G = 1000
const MIN_CHOOSABLE = 2
// Con estos nombres se propone el café con leche si la casa no tiene todavía ninguna dieta con él.
const DEFAULT_MILK_NAME = 'Leche Puleva Omega 3'
const DEFAULT_COFFEE_NAME = 'Café'

export const itemKey = (optionId: string, group: number): string => `${optionId}|${group}`

const isLight = (meal: MealType): boolean => LIGHT_MEALS.includes(meal)
const gramsText = (grams: number): string => String(grams).replace('.', ',')

// «Todos los días» o «Semana 1 · lunes».
export function slotDayLabel(slot: DietSlot): string {
  if (slot.week === null) return 'Todos los días'
  const day = slot.weekday === null ? null : WEEKDAY_LABEL[slot.weekday].toLowerCase()
  return day === null ? `Semana ${slot.week}` : `Semana ${slot.week} · ${day}`
}

// Las que se ofrecen en un bloque: sin las propias archivadas (su opción de la casa se borró; solo quedan por lo ya comido).
export const offeredOptions = (slot: DietSlot): DietOption[] => slot.allOptions.filter((option) => !option.archived)

// En el almuerzo y la cena se elige una entre las de la dieta (radio) y las propias van aparte, con casillas: marcadas
// se pueden elegir cada día en «Plan», pero no desplazan a la elegida. Si no hay de la dieta, todas van juntas.
export function mainGroups(slot: DietSlot): { radio: DietOption[]; own: DietOption[] } {
  const offered = offeredOptions(slot)
  const dietOptions = offered.filter((option) => !option.own)
  return dietOptions.length === 0 ? { radio: offered, own: [] } : { radio: dietOptions, own: offered.filter((option) => option.own) }
}

// Lo que lleva una opción, para la línea de debajo: su descripción o, si no la tiene (las propias), sus elementos.
export function optionDescription(option: DietOption): string | null {
  if (option.description) return option.description
  if (!option.own) return null
  const names = option.items.filter((item) => !isDrinkItem(item)).map((item) => item.name)
  return names.length > 0 ? names.join(', ') : null
}

// Las marcas guardadas de un bloque. En el almuerzo y la cena queda solo la primera marcada de la dieta; las propias
// conservan la suya.
function slotMarks(slot: DietSlot): Array<[string, boolean]> {
  const offered = offeredOptions(slot)
  if (isLight(slot.meal)) {
    const marked = offered.filter((option) => option.selected || option.twins?.some((twin) => twin.selected))
    const kept = new Set((marked.length > 0 ? marked : offered).map((option) => option.id))
    return offered.map((option) => [option.id, kept.has(option.id)])
  }
  const { radio, own } = mainGroups(slot)
  const marked = radio.filter((option) => option.selected)
  const first = (marked.length > 0 ? marked : radio)[0]
  return [
    ...radio.map((option): [string, boolean] => [option.id, option.id === first?.id]),
    ...own.map((option): [string, boolean] => [option.id, option.selected]),
  ]
}

const drinkFromDiet = (diet: Diet): DrinkDraft => ({
  coffeeFoodId: diet.breakfastDrink.coffeeFoodId,
  milkFoodId: diet.breakfastDrink.milkFoodId,
  milkGrams: gramsText(diet.breakfastDrink.milkGrams),
})

export function draftFromDiet(diet: Diet, proposedDrink?: DrinkDraft): ChoiceDraft {
  const options = diet.slots.flatMap(offeredOptions)
  return {
    options: Object.fromEntries(diet.slots.flatMap(slotMarks)),
    items: Object.fromEntries(
      options.flatMap((option) => option.itemGroups.map((group) => [itemKey(option.id, group.group), group.selectedId])),
    ),
    drink: proposedDrink ?? drinkFromDiet(diet),
  }
}

const choosable = (slot: DietSlot): boolean => !slot.isFree && offeredOptions(slot).length >= MIN_CHOOSABLE
const toChoice = (slot: DietSlot): SlotChoice => ({ slot, label: slotDayLabel(slot) })
const byDay = (a: DietSlot, b: DietSlot): number =>
  (a.week ?? 0) - (b.week ?? 0) ||
  (a.weekday ?? 0) - (b.weekday ?? 0) ||
  MEAL_ORDER.indexOf(a.meal) - MEAL_ORDER.indexOf(b.meal)

// Bloques de desayuno, media mañana y merienda con ≥ 2 opciones (casillas), por comida.
export function lightSlots(diet: Diet): Array<{ meal: MealType; slots: SlotChoice[] }> {
  return MEAL_ORDER.filter(isLight).flatMap((meal) => {
    const slots = diet.slots.filter((slot) => slot.meal === meal && choosable(slot)).sort(byDay)
    return slots.length === 0 ? [] : [{ meal, slots: slots.map(toChoice) }]
  })
}

// Almuerzos y cenas con ≥ 2 opciones (radio), por semana y día.
export function mainSlots(diet: Diet): SlotChoice[] {
  return diet.slots
    .filter((slot) => !isLight(slot.meal) && choosable(slot))
    .sort(byDay)
    .map(toChoice)
}

const isUnchosen = (slot: DietSlot): boolean => mainGroups(slot).radio.filter((option) => option.selected).length !== 1

// Los almuerzos y cenas por semana, en el orden en que llegan de mainSlots.
export function mainSlotsByWeek(slots: SlotChoice[]): WeekChoices[] {
  return [...new Set(slots.map(({ slot }) => slot.week))].map((week) => {
    const own = slots.filter(({ slot }) => slot.week === week)
    return { week, slots: own, pending: own.filter(({ slot }) => isUnchosen(slot)).length }
  })
}

// Los «o» de las opciones marcadas en el borrador.
export function groupChoices(diet: Diet, draft: ChoiceDraft): GroupChoice[] {
  return [...diet.slots]
    .sort((a, b) => MEAL_ORDER.indexOf(a.meal) - MEAL_ORDER.indexOf(b.meal) || byDay(a, b))
    .flatMap((slot) => {
      const slotLabel =
        slot.week === null ? MEAL_LABEL[slot.meal] : `${slotDayLabel(slot)} · ${MEAL_LABEL[slot.meal]}`
      return offeredOptions(slot)
        .filter((option) => draft.options[option.id])
        .flatMap((option) => option.itemGroups.map((group) => ({ option, group, slotLabel })))
    })
}

export function toggleOption(draft: ChoiceDraft, optionId: string, selected: boolean): ChoiceDraft {
  return { ...draft, options: { ...draft.options, [optionId]: selected } }
}

export function pickMainOption(draft: ChoiceDraft, slot: DietSlot, optionId: string): ChoiceDraft {
  // Solo cambia la elegida entre las de la dieta: las propias se quedan como estaban.
  const marks = mainGroups(slot).radio.map((option) => [option.id, option.id === optionId])
  return { ...draft, options: { ...draft.options, ...Object.fromEntries(marks) } }
}

export function pickItem(draft: ChoiceDraft, optionId: string, group: number, itemId: string): ChoiceDraft {
  return { ...draft, items: { ...draft.items, [itemKey(optionId, group)]: itemId } }
}

export const hasBreakfast = (diet: Diet): boolean => diet.slots.some((slot) => slot.meal === 'breakfast' && !slot.isFree)

function validMilkGrams(text: string): number | null {
  const grams = parseDecimal(text)
  return grams !== null && grams >= MIN_MILK_G && grams <= MAX_MILK_G ? grams : null
}

// El café con leche solo se propone en una dieta con desayunos en la que aún no se ha elegido: después, «Sin leche»
// y «Sin café» son una elección y no se pisan. Tampoco se propone encima de una bebida ya guardada.
export const needsDrinkProposal = (diet: Diet): boolean =>
  hasBreakfast(diet) &&
  !diet.breakfastDrink.chosen &&
  !diet.breakfastDrink.milkFoodId &&
  !diet.breakfastDrink.coffeeFoodId

// undefined = no hay nada que proponer.
export function drinkProposal(diet: Diet, foods: Food[], latest: LatestDrink | null): DrinkDraft | undefined {
  if (!needsDrinkProposal(diet)) return undefined
  const proposed = proposeDrink(foods, latest)
  return proposed.milkFoodId || proposed.coffeeFoodId ? proposed : undefined
}

// El primer error, en el orden de la pantalla, o null.
export function validateDraft(diet: Diet, draft: ChoiceDraft): DraftError | null {
  const light = lightSlots(diet).flatMap((section) => section.slots)
  const empty = [...light, ...mainSlots(diet)].find(
    ({ slot }) => !offeredOptions(slot).some((option) => draft.options[option.id]),
  )
  if (empty) return { key: empty.slot.id, message: 'Marca al menos una opción.' }
  if (hasBreakfast(diet) && draft.drink.milkFoodId && validMilkGrams(draft.drink.milkGrams) === null) {
    return { key: MILK_KEY, message: `De ${MIN_MILK_G} a ${MAX_MILK_G} g.` }
  }
  return null
}

const sameRecord = <T>(a: Record<string, T>, b: Record<string, T>): boolean =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([key, value]) => b[key] === value)

// Si el borrador se ha apartado de aquel del que partía.
export function hasChanges(base: ChoiceDraft, draft: ChoiceDraft): boolean {
  return !(
    sameRecord(base.options, draft.options) &&
    sameRecord(base.items, draft.items) &&
    sameRecord<string | null>(base.drink, draft.drink)
  )
}

// Todas las opciones y los elementos de cada «o». Sin desayunos, el café con leche no se toca.
export function choicesInput(diet: Diet, draft: ChoiceDraft): DietChoicesInput {
  const options = diet.slots.flatMap(offeredOptions)
  return {
    options: options.flatMap((option) =>
      [option, ...(option.twins ?? [])].map(({ id }) => ({ id, selected: draft.options[option.id] === true })),
    ),
    items: options.flatMap((option) =>
      option.itemGroups.flatMap((group) =>
        group.alternatives.map((item) => ({
          id: item.id,
          selected: draft.items[itemKey(option.id, group.group)] === item.id,
        })),
      ),
    ),
    drink: hasBreakfast(diet)
      ? {
          coffeeFoodId: draft.drink.coffeeFoodId,
          milkFoodId: draft.drink.milkFoodId,
          milkGrams: validMilkGrams(draft.drink.milkGrams) ?? DEFAULT_MILK_G,
        }
      : null,
  }
}

// La propuesta con los gramos ya en número, como la guarda la importación. Cuenta como elegida si viene de una dieta
// anterior o si está completa: a medias, dejaría fijado un «Sin leche» (o «Sin café») que nadie ha elegido.
export function proposeImportDrink(foods: Food[], latest: LatestDrink | null): ImportDrink {
  const proposed = proposeDrink(foods, latest)
  return {
    ...proposed,
    milkGrams: validMilkGrams(proposed.milkGrams) ?? DEFAULT_MILK_G,
    chosen: latest !== null || (proposed.coffeeFoodId !== null && proposed.milkFoodId !== null),
  }
}

// Lo elegido en la última dieta (también «sin»); si no hay ninguna, los alimentos de la casa con ese nombre.
export function proposeDrink(foods: Food[], latest: LatestDrink | null): DrinkDraft {
  const known = new Set(foods.map((food) => food.id))
  const existing = (id: string | null) => (id !== null && known.has(id) ? id : null)
  const named = (name: string) => foods.find((food) => foodKey(food.name) === foodKey(name))?.id ?? null
  if (latest) {
    return {
      coffeeFoodId: existing(latest.coffeeFoodId),
      milkFoodId: existing(latest.milkFoodId),
      milkGrams: gramsText(latest.milkGrams),
    }
  }
  return {
    coffeeFoodId: named(DEFAULT_COFFEE_NAME),
    milkFoodId: named(DEFAULT_MILK_NAME),
    milkGrams: gramsText(DEFAULT_MILK_G),
  }
}
