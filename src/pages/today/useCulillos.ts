import { useState } from 'react'
import type { Catalog } from '@/lib/dayPortions'
import { leftoverAfter } from '@/lib/mealAllocation'
import type { ProposalLine } from '@/lib/mealConsumption'
import type { ConsumptionLine } from '@/lib/mealLogs'
import type { StockItem } from '@/lib/stock'

// `base` es la cantidad que propone el campo: la del plan, más el culillo si se ha pedido usarlo.
export type Culillo = { grams: number; used: boolean; base: number }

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
}

const PENDING_TOLERANCE_G = 0.05

const foodOf = (line: ProposalLine) => ('foodId' in line.target ? line.target.foodId : null)

// «Usar todo» de la confirmación: qué líneas dejarían un culillo y cuáles se lo llevan. Se ofrece en la última línea
// de cada alimento (puede haber una por persona), contando lo que sacan las demás. La cantidad con culillo es la nueva
// base de la línea, así que usarlo no cuenta como ajuste.
export function useCulillos({ stock, foods, lines, currentOf, others, pendingOf }: Input) {
  const [usedAll, setUsedAll] = useState<ReadonlySet<string>>(new Set())

  const culilloOf = (line: ProposalLine): Culillo | null => {
    const foodId = foodOf(line)
    if (foodId === null) return null
    const same = lines.filter((other) => foodOf(other) === foodId)
    if (same.at(-1)?.key !== line.key) return null
    const extra =
      same.slice(0, -1).reduce((sum, other) => sum + currentOf(other), 0) +
      others.reduce((sum, other) => ('foodId' in other && other.foodId === foodId ? sum + other.quantity : sum), 0)
    const leftover = leftoverAfter({ ...line, quantity: line.quantity + extra }, stock, foods.get(foodId))
    if (!leftover || leftover.grams <= (pendingOf?.(foodId) ?? 0) + PENDING_TOLERANCE_G) return null
    const used = usedAll.has(line.key)
    const base = used ? Math.round((line.quantity + leftover.grams) * 100) / 100 : line.quantity
    return { grams: leftover.grams, used, base }
  }

  const baseOf = (line: ProposalLine): number => culilloOf(line)?.base ?? line.quantity

  const toggle = (key: string) =>
    setUsedAll((current) => {
      const next = new Set(current)
      if (!next.delete(key)) next.add(key)
      return next
    })

  // La cantidad de la línea se cambia por otro lado: su envase ya no se da por acabado.
  const drop = (key: string) =>
    setUsedAll((current) => {
      if (!current.has(key)) return current
      const next = new Set(current)
      next.delete(key)
      return next
    })

  return { culilloOf, baseOf, toggle, drop, reset: () => setUsedAll(new Set()) }
}
