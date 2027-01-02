// Issue 244: lo que la interfaz necesita saber de «no lo como»: qué cambia en una comida, en cuántos platos sale un
// alimento y cómo quedaría cada uno. Puro: las cantidades salen del mismo motor que «Hoy».
import { firstOption, type MenuEntry } from '@/lib/dayMenu'
import { fixedLines, type Catalog } from '@/lib/dayPortions'
import { homePortions, type DayPerson, type DayView } from '@/lib/dayView'
import { MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import type { Diet, DietItem, DietOption, DietSlot } from '@/lib/diets'
import { isMainRole } from '@/lib/dishes'
import { entryChanges, personalEntry, type EntryChanges, type PersonExclusions } from '@/lib/foodExclusions'
import type { Macros } from '@/lib/nutrition'

// «Sin X» y «Y en vez de X» de la comida de una persona.
export function mealChanges(view: DayView, userId: string, meal: MealType): EntryChanges {
  const entry = view.people.find((person) => person.member.userId === userId)?.menu.find((item) => item.meal === meal)
  return entry ? entryChanges(entry, view.catalog) : { removed: [], replaced: [] }
}

export type MainRole = 'main_protein' | 'main_carb'
type Appearance = { key: string; name: string; isMain: boolean; role: MainRole | null; diet: Diet; slot: DietSlot; option: DietOption }

const itemName = (item: DietItem, catalog: Catalog) => (item.dishId === null ? item.name : (catalog.dishes.get(item.dishId)?.name ?? item.name))

// Cada plato (o alimento suelto de una comida) de las dietas que lleva el alimento, una vez, con la primera opción en la
// que sale. Solo las opciones marcadas.
function appearances(diets: Diet[], catalog: Catalog, foodId: string): Appearance[] {
  const found = new Map<string, Appearance>()
  const slots = diets.flatMap((diet) => diet.slots.map((slot) => ({ diet, slot })))
  slots.sort((a, b) => MEAL_ORDER.indexOf(a.slot.meal) - MEAL_ORDER.indexOf(b.slot.meal))
  for (const { diet, slot } of slots) {
    if (slot.isFree) continue
    for (const option of slot.options.filter((item) => !item.archived)) {
      for (const item of option.items) {
        const ofItem: Array<MainRole | null> = item.dishId === null
          ? (item.foodId === foodId ? [(item.mainRole as MainRole | null | undefined) ?? null] : [])
          : (catalog.dishes.get(item.dishId)?.ingredients ?? [])
              .filter((ingredient) => ingredient.foodId === foodId)
              .map((ingredient) => (isMainRole(ingredient.role) ? (ingredient.role as MainRole) : null))
        if (ofItem.length === 0) continue
        const key = item.dishId ?? `${slot.meal}:${option.name}`
        const previous = found.get(key)
        const role = ofItem.find((value) => value !== null) ?? previous?.role ?? null
        const isMain = role !== null
        found.set(key, previous ? { ...previous, isMain, role } : { key, name: itemName(item, catalog), isMain, role, diet, slot, option })
      }
    }
  }
  return [...found.values()]
}

// En cuántos platos sale y si en alguno es principal (entonces el sustituto es obligatorio).
export function exclusionUse(diets: Diet[], catalog: Catalog, foodId: string): { dishCount: number; isMain: boolean; role: MainRole | null; mainCount: number } {
  const found = appearances(diets, catalog, foodId)
  const mains = found.filter((item) => item.isMain)
  return { dishCount: found.length, isMain: mains.length > 0, role: mains[0]?.role ?? null, mainCount: mains.length }
}

type Own = ReadonlyArray<{ foodId: string; substituteFoodId: string | null }>
// Las reglas de «No lo como» para un alimento y su sustituto, las mismas en la hoja y en el MCP. `own`: lo que ya no
// come esa persona.
export function exclusionCheck(diets: Diet[], catalog: Catalog, own: Own, foodId: string, substituteId: string | null) {
  const use = exclusionUse(diets, catalog, foodId)
  const macro: 'carbs' | 'protein' = use.role === 'main_carb' ? 'carbs' : 'protein'
  const excluded = new Set(own.map((item) => item.foodId))
  const substitute = substituteId === null ? null : (catalog.foods.get(substituteId) ?? null)
  return {
    use,
    macro,
    macroWord: macro === 'carbs' ? 'hidratos' : 'proteína',
    // Ya es lo que come en lugar de otra cosa: primero hay que cambiar aquello.
    standsFor: own.find((item) => item.substituteFoodId === foodId && item.foodId !== foodId) ?? null,
    // Lo que se puede poner en su lugar.
    options: [...catalog.foods.values()].filter((item) => !item.household && item.id !== foodId && !excluded.has(item.id)),
    // Un principal exige un sustituto que lleve su macro.
    lacksMacro: use.isMain && substitute !== null && substitute[macro] <= 0,
  }
}

export const lowerFirst = (text: string): string => text.charAt(0).toLocaleLowerCase('es') + text.slice(1)

const joined = (names: string[], last: string) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} ${last} ${names[names.length - 1]}` : (names[0] ?? ''))

// «Sin champiñones ni cebolla» y «Con pechuga de pollo en vez de salmón».
export function changeLines({ removed, replaced }: EntryChanges): string[] {
  return [
    ...(removed.length > 0 ? [`Sin ${joined(removed.map(lowerFirst), 'ni')}`] : []),
    ...replaced.map(({ from, to }) => `Con ${lowerFirst(to)} en vez de ${lowerFirst(from)}`),
  ]
}

export const kcalDiffText = (diff: number): string => {
  const rounded = Math.round(diff)
  if (rounded === 0) return 'Mismas kcal'
  return `${Math.abs(rounded)} kcal ${rounded < 0 ? 'menos' : 'más'}`
}

export type ExclusionPreview = {
  key: string
  meal: MealType
  name: string
  isMain: boolean
  // Gramos del alimento en la ración de esa persona, y de lo que va en su lugar (null = nada). También null si no se
  // pueden calcular (principal sin objetivo) o si va «a gusto».
  fromGrams: number | null
  toGrams: number | null
  // Diferencia de la comida entera (después − antes); null sin objetivo y sin cantidades.
  kcalDiff: number | null
  proteinDiff: number | null
  carbsDiff: number | null
}

type PreviewInput = {
  view: DayView
  userId: string
  // Las dietas vigentes, con su detalle.
  diets: Diet[]
  foodId: string
  substituteFoodId: string | null
}

const EMPTY_POT: PersonExclusions['pot'] = new Map()

// La comida del plato calculada como la de ese día, con y sin el «no lo como».
function mealOf(view: DayView, person: DayPerson, entry: MenuEntry, own: Map<string, string | null>) {
  const exclusions = { own, pot: person.exclusions?.pot ?? EMPTY_POT }
  const chooser = { ...person, exclusions, awayMeals: person.awayMeals.filter((meal) => meal !== entry.meal) }
  const menu = [...person.planMenu.filter((item) => item.meal !== entry.meal), entry].sort((a, b) => MEAL_ORDER.indexOf(a.meal) - MEAL_ORDER.indexOf(b.meal))
  const portion = homePortions(view, chooser, entry.meal, menu)?.meals[entry.meal] ?? null
  const personal = personalEntry(entry, exclusions, view.catalog)
  return { portion, lines: fixedLines(personal, view.catalog) }
}

const gramsOfFood = (meal: ReturnType<typeof mealOf>, foodId: string): number | null => {
  const found = [
    ...(meal.portion?.mains ?? []).filter((main) => main.foodId === foodId).map((main) => main.grams),
    ...meal.lines.filter((line) => line.foodId === foodId && line.grams !== null).map((line) => line.grams as number),
  ]
  return found.length === 0 ? null : found.reduce((sum, grams) => sum + grams, 0)
}

export function exclusionPreview({ view, userId, diets, foodId, substituteFoodId }: PreviewInput): ExclusionPreview[] {
  const person = view.people.find((item) => item.member.userId === userId)
  if (!person) return []
  const without = new Map(person.exclusions?.own ?? [])
  without.delete(foodId)
  const excluded = new Map(without).set(foodId, substituteFoodId)

  return appearances(diets, view.catalog, foodId).map(({ key, name, isMain, diet, slot, option }) => {
    const entry: MenuEntry = { meal: slot.meal, diet, slot, option: option ?? firstOption(slot, diet), isFree: false }
    const before = mealOf(view, person, entry, without)
    const after = mealOf(view, person, entry, excluded)
    const diff = (macro: keyof Macros) => (before.portion && after.portion ? after.portion.macros[macro] - before.portion.macros[macro] : null)
    const was = gramsOfFood(before, foodId)
    const substituted = substituteFoodId === null ? null : gramsOfFood(after, substituteFoodId)
    const already = substituteFoodId === null ? null : gramsOfFood(before, substituteFoodId)
    return {
      key,
      meal: slot.meal,
      name,
      isMain,
      fromGrams: was,
      toGrams: substituted === null ? null : substituted - (already ?? 0),
      kcalDiff: diff('kcal'),
      proteinDiff: diff('protein'),
      carbsDiff: diff('carbs'),
    }
  })
}
