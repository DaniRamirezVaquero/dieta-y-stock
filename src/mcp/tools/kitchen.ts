import { fixedLines } from '@/lib/dayPortions'
import type { DayPerson, DayView } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import { ownerIn, round, type Owner } from '../shared'

type Line = { alimento: string; gramos: number }

const sorted = (totals: Map<string, number>): Line[] =>
  [...totals].map(([alimento, gramos]) => ({ alimento, gramos: round(gramos) })).sort((a, b) => a.alimento.localeCompare(b.alimento))

const add = (totals: Map<string, number>, name: string, grams: number) => totals.set(name, (totals.get(name) ?? 0) + grams)

// Gramos de ingredientes que come una persona de una comida: sus principales y los fijos que no son de la olla.
function eaten(view: DayView, person: DayPerson, meal: MealType) {
  const entry = person.menu.find((item) => item.meal === meal)
  if (!entry || entry.isFree || !entry.option || person.awayMeals.includes(meal)) return null
  const lines = fixedLines(entry, view.catalog)
  return { entry, mains: person.portions?.meals[meal]?.mains ?? [], lines }
}

// Lo que hay que cocinar en una comida para toda la casa: gramos totales por alimento y, aparte, los de cada persona
// («yo» es el dueño del token). Solo gramos de ingredientes: ni macros ni objetivos ni nombres de nadie más.
export function kitchenOut(view: DayView, owner: Owner, meal: MealType) {
  const total = new Map<string, number>()
  const perPerson: { quien: string; alimentos: Line[] }[] = []
  const pots = new Set<string>()
  const others = view.people.filter((person) => person.member.userId !== owner.userId)
  const diners = [ownerIn(view, owner), ...others]

  diners.forEach((person, index) => {
    const eats = eaten(view, person, meal)
    if (!eats) return
    const own = new Map<string, number>()
    for (const main of eats.mains) add(own, main.foodName, main.grams)
    for (const line of eats.lines) {
      if (line.grams === null) continue
      if (line.basis === 'batch') {
        // La olla se cocina una vez para quienes comen la misma opción, no una por persona.
        const key = `${eats.entry.option?.id}:${line.dishId}:${line.foodId}`
        if (!pots.has(key)) add(total, line.foodName, line.grams)
        pots.add(key)
      } else {
        add(own, line.foodName, line.grams)
      }
    }
    for (const [name, grams] of own) add(total, name, grams)
    perPerson.push({ quien: index === 0 ? 'yo' : others.length > 1 ? `otra persona ${index}` : 'otra persona', alimentos: sorted(own) })
  })

  if (perPerson.length === 0) return null
  return {
    gramos_totales_de_la_casa: sorted(total),
    por_persona: perPerson,
    nota: 'Gramos de ingredientes en crudo para cocinar; lo de la olla (tandas) cuenta una vez, y no entra el batido ni lo añadido a mano.',
  }
}
