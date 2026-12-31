import { useState } from 'react'
import type { Catalog } from '@/lib/dayPortions'
import { leftoverAfter } from '@/lib/mealAllocation'
import type { ProposalLine } from '@/lib/mealConsumption'
import type { ConsumptionLine } from '@/lib/mealLogs'
import type { StockItem } from '@/lib/stock'
import { fetchStockScraps, keepStockScraps } from '@/lib/stockScraps'

// `base` es la cantidad que propone el campo: la del plan, más el resto si se ha contestado que ya no queda.
export type ScrapAnswer = 'gone' | 'kept'
export type Culillo = { grams: number; taken: number; itemId: string; answer: ScrapAnswer | null; base: number }

type Input = {
  stock: StockItem[]
  foods: Catalog['foods']
  // Las líneas del plan, en el orden en que salen, y lo que hay ahora en cada campo.
  lines: ProposalLine[]
  currentOf: (line: ProposalLine) => number
  // Lo que además sale en esa comida por quien come «otra cosa»: gasta de los mismos envases.
  others: ConsumptionLine[]
  // Gramos de cada alimento que aún tienen que gastar comidas pendientes (la parte de quien no confirma ahora…):
  // un resto que cubren no es un culillo, tiene dueño (bug 61).
  pendingOf?: (foodId: string) => number
  initial?: Array<[string, ScrapAnswer]>
}

const PENDING_TOLERANCE_G = 0.05
const KEPT_TOLERANCE_G = 0.5

// Con la comida ya guardada, los «Sigue ahí»: se apuntan los envases que han quedado con ese resto. Si algo falla,
// se volverá a preguntar en «Pendientes»; la comida no se toca.
export async function keepAnswered(householdId: string, kept: Array<{ foodId: string; grams: number }>): Promise<void> {
  if (kept.length === 0) return
  try {
    const { data } = await fetchStockScraps(householdId)
    const items = (data ?? [])
      .filter((scrap) => kept.some((item) => item.foodId === scrap.foodId && Math.abs(item.grams - scrap.quantity) <= KEPT_TOLERANCE_G))
      .map((scrap) => scrap.itemId)
    if (items.length > 0) await keepStockScraps(householdId, items)
  } catch {
    // Solo es un recordatorio.
  }
}

export const foodOfLine = (line: ProposalLine) => ('foodId' in line.target ? line.target.foodId : null)

// La pregunta por los restos al confirmar (issue 420): qué líneas dejarían un resto y qué se ha contestado. Se calcula
// en la última línea de cada alimento (puede haber una por persona), contando lo que sacan las demás. Con «Ya no queda»
// la cantidad con el resto es la nueva base de la línea, así que no cuenta como ajuste.
export function useCulillos({ stock, foods, lines, currentOf, others, pendingOf, initial = [] }: Input) {
  // Por alimento.
  const [answers, setAnswers] = useState<ReadonlyMap<string, ScrapAnswer>>(() => new Map(initial))

  const culilloOf = (line: ProposalLine): Culillo | null => {
    const foodId = foodOfLine(line)
    if (foodId === null) return null
    const same = lines.filter((other) => foodOfLine(other) === foodId)
    if (same.at(-1)?.key !== line.key) return null
    const extra =
      same.slice(0, -1).reduce((sum, other) => sum + currentOf(other), 0) +
      others.reduce((sum, other) => ('foodId' in other && other.foodId === foodId ? sum + other.quantity : sum), 0)
    const taken = line.quantity + extra
    const leftover = leftoverAfter({ ...line, quantity: taken }, stock, foods.get(foodId))
    if (!leftover || leftover.grams <= (pendingOf?.(foodId) ?? 0) + PENDING_TOLERANCE_G) return null
    const answer = answers.get(foodId) ?? null
    const base = answer === 'gone' ? Math.round((line.quantity + leftover.grams) * 100) / 100 : line.quantity
    return { grams: leftover.grams, taken, itemId: leftover.itemId, answer, base }
  }

  const baseOf = (line: ProposalLine): number => culilloOf(line)?.base ?? line.quantity

  // null = «Deshacer».
  const answer = (foodId: string, value: ScrapAnswer | null) =>
    setAnswers((current) => {
      const next = new Map(current)
      if (value === null) next.delete(foodId)
      else next.set(foodId, value)
      return next
    })

  // La cantidad de una línea se cambia a mano: lo contestado de su alimento deja de valer.
  const drop = (key: string) => {
    const line = lines.find((item) => item.key === key)
    const foodId = line ? foodOfLine(line) : null
    if (foodId === null) return
    setAnswers((current) => {
      if (!current.has(foodId)) return current
      const next = new Map(current)
      next.delete(foodId)
      return next
    })
  }

  return { answers, culilloOf, baseOf, answer, drop }
}
