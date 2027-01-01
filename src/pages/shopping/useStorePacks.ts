import { useMemo } from 'react'
import type { StorageLocation } from '@/lib/catalogLabels'
import type { Dish } from '@/lib/dishes'
import type { Food } from '@/lib/foods'
import { draftsToSave, freeNumbers, toPackInputs } from '@/lib/packDraft'
import { proposePacks, type ProposedPack } from '@/lib/packProposal'
import type { StoreLine } from '@/lib/shoppingStore'
import type { StockItem, StockPackInput } from '@/lib/stock'
import { useMealNeeds } from '@/pages/stock/useMealNeeds'
import { usePackDraft, type PackActions, type PackView } from '@/pages/stock/usePackDraft'

type Inputs = {
  householdId: string | null
  today: string
  // null mientras carga.
  lines: StoreLine[] | null
  chosen: ReadonlyMap<string, StorageLocation>
  foods: Food[] | undefined
  dishes: Dish[] | undefined
  stock: StockItem[] | undefined
}

export type LinePacks = { view: PackView; numbers: number[]; actions: PackActions; setTotal: (grams: number) => void }

const destinationOf = (line: StoreLine, chosen: ReadonlyMap<string, StorageLocation>): StorageLocation => chosen.get(line.itemId) ?? line.proposed

// Paquetes de «Dónde guardar» (fase 54): cada compra de la carnicería que va al congelador se reparte en un paquete por
// comida del plan. Los números se asignan en el orden de las líneas, que es el orden en que se guardan.
export function useStorePacks({ householdId, today, lines, chosen, foods, dishes, stock }: Inputs) {
  const needs = useMealNeeds(householdId, today)

  const proposals = useMemo<Record<string, ProposedPack[]>>(() => {
    if (!lines || !needs || !foods || !dishes) return {}
    const catalog = { foods: new Map(foods.map((food) => [food.id, food])), dishes: new Map(dishes.map((dish) => [dish.id, dish])) }
    return Object.fromEntries(
      lines
        .filter((line) => line.butcher && destinationOf(line, chosen) === 'freezer')
        .map((line) => [line.itemId, proposePacks({ needs, catalog, foodId: line.foodId, purchaseDate: today, quantity: line.grams }).packs]),
    )
  }, [lines, chosen, needs, foods, dishes, today])
  const { viewOf, actionsOf, setTotal, discard } = usePackDraft(proposals)

  // Líneas con paquetes a la vista, con su número y los pesos escritos.
  const byLine = new Map<string, LinePacks>()
  const taken = new Set((stock ?? []).flatMap((item) => (item.pack ? [item.pack.no] : [])))
  for (const line of lines ?? []) {
    if (!(line.itemId in proposals)) continue
    const view = viewOf(line.itemId, line.grams)
    if (view.drafts.length === 0) continue
    // El sobrante lleva su propio número: cuenta para la línea siguiente.
    const numbers = freeNumbers(taken, draftsToSave(view.drafts, view.total).length)
    numbers.forEach((no) => taken.add(no))
    byLine.set(line.itemId, {
      view,
      numbers,
      actions: actionsOf(line.itemId, line.grams),
      setTotal: (grams) => setTotal(line.itemId, grams, line.grams),
    })
  }

  // Lo que entra en stock de esa línea y sus paquetes, o null si se guarda sin paquetes. El total puede estar corregido.
  const saveOf = (line: StoreLine): { grams: number; packs: StockPackInput[] } | null => {
    const found = byLine.get(line.itemId)
    return found ? { grams: found.view.total, packs: toPackInputs(draftsToSave(found.view.drafts, found.view.total)) } : null
  }

  return { packsOf: (line: StoreLine): LinePacks | undefined => byLine.get(line.itemId), saveOf, discard }
}
