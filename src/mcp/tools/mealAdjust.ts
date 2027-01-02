import type { Catalog } from '@/lib/dayPortions'
import { fixedLines, dishShare } from '@/lib/dayPortions'
import type { DayPerson } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import type { Food } from '@/lib/foods'
import { addedExtras, replacementGrams } from '@/lib/mealAdded'
import { freshKey, type ProposalLine } from '@/lib/mealConsumption'
import type { AddedItem } from '@/lib/mealDetail'
import { lineKey, mainKey } from '@/lib/mealEditState'
import { actualMealMacros, type MealExtra } from '@/lib/mealIntake'
import { defaultAddedGrams } from '@/lib/mealOther'
import { addMacros, type Macros } from '@/lib/nutrition'
import { normalizeSearch } from '@/lib/text'
import { pick } from './shoppingWrite'

// Confirmar con cambios (issues 69 y 477): lo mismo que escribir otra cantidad, cambiar un alimento o añadir uno en la
// pantalla de confirmar. Lo de cada persona va con `adjustMeal`; lo que sale de la olla compartida, con `adjustPot`.

export type Adjustment = {
  quien: 'yo' | 'otra' | 'olla'
  // Lo que se corrige o cambia: un alimento o plato preparado de la comida.
  alimento?: string
  gramos?: number
  raciones?: number
  cambiar_por?: string
  anadir?: string
}

export type Adjusted = {
  macros: Macros | null
  // Cantidad nueva por clave de línea de stock.
  values: Map<string, number>
  // Para `meal_logs.detail`, como lo guarda el formulario.
  mains: Map<string, number>
  lines: Map<string, number>
  added: AddedItem[]
  changed: boolean
}

type Input = {
  person: DayPerson
  // La persona con lo que come en casa en esa comida (`eatingAtHome`).
  atHome: DayPerson
  meal: MealType
  // Las líneas propuestas que salen (sin el batido ya tomado).
  proposed: ProposalLine[]
  catalog: Catalog
  changes: Adjustment[]
}

type Target =
  | { name: string; kind: 'main'; ingredientId: string; food: Food; grams: number }
  | { name: string; kind: 'line'; line: ProposalLine; foodId: string }
  | { name: string; kind: 'prepared'; line: ProposalLine; dishId: string }

const round2 = (value: number) => Math.round(value * 100) / 100
const SAME = 0.05

// El alimento del catálogo que se nombra para cambiar o añadir; el motivo (texto) si no hay uno solo.
export function catalogFood(catalog: Catalog, wanted: string): Food | string {
  const foods = [...catalog.foods.values()].filter((food) => !food.household)
  const found = pick(foods, wanted, 'en el catálogo')
  return typeof found === 'string' ? `${found} Si no existe, créalo antes con crear_alimento.` : found
}

const mainsOf = (atHome: DayPerson, meal: MealType, catalog: Catalog): Extract<Target, { kind: 'main' }>[] =>
  (atHome.portions?.meals[meal]?.mains ?? []).flatMap((main) => {
    const food = catalog.foods.get(main.foodId)
    return food
      ? [{ name: main.foodName, kind: 'main' as const, ingredientId: main.ingredientId, food, grams: main.grams }]
      : []
  })

const dishOfIngredient = (catalog: Catalog, ingredientId: string) =>
  [...catalog.dishes.values()].find((dish) => dish.ingredients.some((part) => part.id === ingredientId))

const byName = <T extends { name: string }>(targets: T[], wanted: string): T | string => {
  const search = normalizeSearch(wanted)
  const exact = targets.filter((target) => normalizeSearch(target.name) === search)
  const found = exact.length > 0 ? exact : targets.filter((target) => normalizeSearch(target.name).includes(search))
  if (found.length === 1) return found[0]
  const names = targets.map((target) => target.name).join(', ')
  return `No sé qué cambiar con «${wanted}». Se pueden cambiar: ${names || 'nada en esa comida'}.`
}

// Cambiar algo de un plato por otro alimento deja su ración preparada en casa (issue 300): la propuesta lo necesita.
export function freshKeysOf({ person, atHome, meal, catalog, changes }: Omit<Input, 'proposed'>): string[] {
  return changes.flatMap((change) => {
    if (change.cambiar_por === undefined || change.alimento === undefined) return []
    const target = byName(mainsOf(atHome, meal, catalog), change.alimento)
    if (typeof target === 'string') return []
    const dish = dishOfIngredient(catalog, target.ingredientId)
    return dish ? [freshKey(person.member.userId, dish.id)] : []
  })
}

// Devuelve el motivo (texto) si algún ajuste no se puede aplicar.
export function adjustMeal({ person, atHome, meal, proposed, catalog, changes }: Input): Adjusted | string {
  const userId = person.member.userId
  const portion = atHome.portions?.meals[meal]
  const lineTargets = proposed.flatMap((line): Target[] => {
    if (line.owner !== userId || line.role === 'main') return []
    if ('dishId' in line.target) return [{ name: line.name, kind: 'prepared', line, dishId: line.target.dishId }]
    return line.unit === 'g' ? [{ name: line.name, kind: 'line', line, foodId: line.target.foodId }] : []
  })
  const targets = [...mainsOf(atHome, meal, catalog), ...lineTargets]
  const own = person.menu.find((entry) => entry.meal === meal)
  // Lo «a gusto» sin gramos cuenta con su estimación (issue 290), igual que en el formulario.
  const counts = (line: ProposalLine, foodId: string) => {
    if (line.role !== 'fixed' || !own) return true
    const matching = fixedLines(own, catalog).filter((fixed) => fixed.foodId === foodId)
    return matching.length === 0 || matching.some((fixed) => fixed.counts || (line.estimated === true && fixed.estimatedG !== null))
  }

  // Lo fijo de un plato se resta como se sumó (#473).
  const shareOf = (line: ProposalLine, foodId: string) =>
    line.role === 'fixed' && own ? dishShare(own, catalog, foodId) : 0

  const values = new Map<string, number>()
  const mains = new Map<string, number>()
  const lines = new Map<string, number>()
  const added: AddedItem[] = []
  const extras: MealExtra[] = []
  const seen = new Set<Target>()
  const add = (food: Food, grams: number, replaces?: string) => {
    added.push({ key: `a${added.length + 1}`, userId, foodId: food.id, grams, ...(replaces ? { replaces } : {}) })
  }
  // Una línea puede sumar varios ingredientes del mismo alimento: se le suma la diferencia.
  const shiftLine = (target: Extract<Target, { kind: 'main' }>, delta: number) => {
    const found = proposed.filter((item) => item.owner === userId && item.ingredientIds?.includes(target.ingredientId))
    if (found.length !== 1 || !('foodId' in found[0].target) || found[0].target.foodId !== target.food.id) return
    values.set(found[0].key, Math.max(0, round2((values.get(found[0].key) ?? found[0].quantity) + delta)))
  }

  for (const change of changes) {
    if (change.anadir !== undefined) {
      const food = catalogFood(catalog, change.anadir)
      if (typeof food === 'string') return food
      const grams = change.gramos ?? defaultAddedGrams(food)
      if (!grams) return `¿Cuántos gramos de «${food.name}»?`
      add(food, grams)
      continue
    }
    const target = byName(targets, change.alimento ?? '')
    if (typeof target === 'string') return target
    if (seen.has(target)) return `«${target.name}» va repetido.`
    seen.add(target)
    if (change.cambiar_por !== undefined) {
      if (target.kind === 'prepared') return `«${target.name}» es un plato preparado: quita las raciones o cambia un alimento suyo.`
      const to = catalogFood(catalog, change.cambiar_por)
      if (typeof to === 'string') return to
      const from = target.kind === 'main' ? target.food : catalog.foods.get(target.foodId)
      const before = target.kind === 'main' ? target.grams : target.line.quantity
      const grams = change.gramos ?? (from ? replacementGrams(from, before, to) : null)
      if (!grams) return `No sé cuánto de «${to.name}» equivale a «${target.name}»: dime los gramos.`
      if (target.kind === 'main') {
        mains.set(target.ingredientId, 0)
        shiftLine(target, -target.grams)
        add(to, grams, mainKey(userId, target.ingredientId))
      } else {
        values.set(target.line.key, 0)
        lines.set(target.line.key, 0)
        if (counts(target.line, target.foodId)) extras.push({ foodId: target.foodId, planned: target.line.quantity, eaten: 0, dishShare: shareOf(target.line, target.foodId) })
        add(to, grams, lineKey(target.line.key))
      }
      continue
    }
    if (target.kind === 'prepared') {
      const servings = change.raciones
      if (servings === undefined) return `«${target.name}» es un plato preparado: dime las raciones (0 = no lo tomó).`
      if (servings === target.line.quantity) continue
      values.set(target.line.key, servings)
      lines.set(target.line.key, servings)
      // Quitado: sus principales se bajan de los macros, como con la ✕ de la app.
      if (servings === 0) {
        const ids = new Set((catalog.dishes.get(target.dishId)?.ingredients ?? []).map((part) => part.id))
        for (const main of mainsOf(atHome, meal, catalog)) if (ids.has(main.ingredientId)) mains.set(main.ingredientId, 0)
      }
      continue
    }
    if (change.gramos === undefined) return `¿Cuántos gramos de «${target.name}»?`
    if (target.kind === 'main') {
      if (Math.abs(change.gramos - target.grams) <= SAME) continue
      mains.set(target.ingredientId, change.gramos)
      shiftLine(target, change.gramos - target.grams)
    } else {
      if (Math.abs(change.gramos - target.line.quantity) <= SAME) continue
      values.set(target.line.key, change.gramos)
      lines.set(target.line.key, change.gramos)
      if (counts(target.line, target.foodId)) {
        extras.push({ foodId: target.foodId, planned: target.line.quantity, eaten: change.gramos, dishShare: shareOf(target.line, target.foodId) })
      }
    }
  }
  const extraMacros = person.addedMacros[meal]
  const macros = actualMealMacros(
    portion && extraMacros ? { ...portion, macros: addMacros(portion.macros, extraMacros) } : portion,
    mains,
    catalog,
    [...extras, ...addedExtras(added)],
  )
  return { macros, values, mains, lines, added, changed: mains.size + lines.size + added.length + values.size > 0 }
}

// Lo de la olla compartida (líneas sin dueño): gramos, o raciones si sale de un plato preparado.
export function adjustPot(proposed: ProposalLine[], changes: Adjustment[]): Map<string, number> | string {
  const targets = proposed.filter((line) => line.owner === null && line.role !== 'main')
  const values = new Map<string, number>()
  if (changes.length > 0 && targets.length === 0) {
    return 'No hay nada de la olla que ajustar en esta comida: no se cocina para varios o ya salió con quien comió antes.'
  }
  for (const change of changes) {
    if (change.cambiar_por !== undefined || change.anadir !== undefined) {
      return 'En la olla solo se corrigen cantidades; cambiar o añadir un alimento va por persona.'
    }
    const target = byName(targets, change.alimento ?? '')
    if (typeof target === 'string') return target
    if (values.has(target.key)) return `«${target.name}» va repetido.`
    const quantity = target.unit === 'servings' ? change.raciones : change.gramos
    if (quantity === undefined) return `¿Cuántos ${target.unit === 'servings' ? 'raciones' : 'gramos'} de «${target.name}»?`
    values.set(target.key, quantity)
  }
  return values
}
