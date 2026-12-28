import type { Catalog } from '@/lib/dayPortions'
import { fixedLines } from '@/lib/dayPortions'
import type { DayPerson } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import type { ProposalLine } from '@/lib/mealConsumption'
import { actualMealMacros, type MealExtra } from '@/lib/mealIntake'
import { addMacros, type Macros } from '@/lib/nutrition'
import { normalizeSearch } from '@/lib/text'

// Confirmar con otros gramos (issue 69): lo mismo que escribir otra cantidad en la pantalla de confirmar. Solo lo que es
// de esa persona: sus principales, sus fijos, su batido y lo añadido; lo de la olla o de un plato preparado, en la app.

export type Adjustment = { alimento: string; gramos: number }
export type Adjusted = {
  macros: Macros | null
  // Gramos nuevos por clave de línea de stock.
  values: Map<string, number>
  // Para `meal_logs.detail`, como lo guarda el formulario.
  mains: Map<string, number>
  lines: Map<string, number>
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
  | { name: string; kind: 'main'; ingredientId: string; foodId: string; grams: number }
  | { name: string; kind: 'line'; line: ProposalLine; foodId: string }

// Devuelve el motivo (texto) si algún ajuste no se puede aplicar.
export function adjustMeal({ person, atHome, meal, proposed, catalog, changes }: Input): Adjusted | string {
  const userId = person.member.userId
  const portion = atHome.portions?.meals[meal]
  const mainTargets = (portion?.mains ?? []).map(
    (main): Target => ({ name: main.foodName, kind: 'main', ingredientId: main.ingredientId, foodId: main.foodId, grams: main.grams }),
  )
  const lineTargets = proposed.flatMap((line): Target[] =>
    line.owner === userId && line.unit === 'g' && line.role !== 'main' && 'foodId' in line.target
      ? [{ name: line.name, kind: 'line', line, foodId: line.target.foodId }]
      : [],
  )
  const targets = [...mainTargets, ...lineTargets]
  const own = person.menu.find((entry) => entry.meal === meal)
  // Lo «a gusto» sin gramos cuenta con su estimación (issue 290), igual que en el formulario.
  const counts = (line: ProposalLine, foodId: string) => {
    if (line.role !== 'fixed' || !own) return true
    const matching = fixedLines(own, catalog).filter((fixed) => fixed.foodId === foodId)
    return matching.length === 0 || matching.some((fixed) => fixed.counts || (line.estimated === true && fixed.estimatedG !== null))
  }

  const values = new Map<string, number>()
  const mains = new Map<string, number>()
  const lines = new Map<string, number>()
  const extras: MealExtra[] = []
  const seen = new Set<Target>()
  for (const change of changes) {
    const wanted = normalizeSearch(change.alimento)
    const exact = targets.filter((target) => normalizeSearch(target.name) === wanted)
    const found = exact.length > 0 ? exact : targets.filter((target) => normalizeSearch(target.name).includes(wanted))
    if (found.length !== 1) {
      const names = targets.map((target) => target.name).join(', ')
      return `No sé qué gramos cambiar con «${change.alimento}». Se pueden cambiar: ${names || 'ninguno en esa comida'}.`
    }
    const target = found[0]
    if (seen.has(target)) return `«${target.name}» va repetido.`
    seen.add(target)
    if (target.kind === 'main') {
      const line = proposed.filter((item) => item.owner === userId && item.ingredientIds?.includes(target.ingredientId))
      if (line.length !== 1 || !('foodId' in line[0].target) || line[0].target.foodId !== target.foodId) {
        return `«${target.name}» sale de la olla, de un plato preparado o de un cambio de alimento: ajústalo en la app.`
      }
      if (Math.abs(change.gramos - target.grams) <= 0.05) continue
      mains.set(target.ingredientId, change.gramos)
      // Una línea puede sumar varios ingredientes del mismo alimento: se le suma la diferencia.
      const before = values.get(line[0].key) ?? line[0].quantity
      values.set(line[0].key, Math.max(0, Math.round((before + change.gramos - target.grams) * 100) / 100))
    } else {
      if (Math.abs(change.gramos - target.line.quantity) <= 0.05) continue
      values.set(target.line.key, change.gramos)
      lines.set(target.line.key, change.gramos)
      if (counts(target.line, target.foodId)) {
        extras.push({ foodId: target.foodId, planned: target.line.quantity, eaten: change.gramos })
      }
    }
  }
  const added = person.addedMacros[meal]
  const macros = actualMealMacros(portion && added ? { ...portion, macros: addMacros(portion.macros, added) } : portion, mains, catalog, extras)
  return { macros, values, mains, lines }
}
