import { useMemo, useState } from 'react'
import type { StorageLocation } from '@/lib/catalogLabels'
import type { Dish } from '@/lib/dishes'
import type { Food } from '@/lib/foods'
import { draftsToSave, freeNumbers, packsAreValid, toPackInputs, type DraftPack } from '@/lib/packDraft'
import { proposePacks, type ProposedPack } from '@/lib/packProposal'
import type { StoreLine } from '@/lib/shoppingStore'
import type { StockItem, StockPackInput } from '@/lib/stock'
import { useMealNeeds } from '@/pages/stock/useMealNeeds'
import { usePackDraft } from '@/pages/stock/usePackDraft'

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

export type LinePacks = { drafts: DraftPack[]; numbers: number[]; reveal: number }

const destinationOf = (line: StoreLine, chosen: ReadonlyMap<string, StorageLocation>): StorageLocation => chosen.get(line.itemId) ?? line.proposed

// Paquetes de «Dónde guardar» (fase 54): cada compra de la carnicería que va al congelador se reparte en un paquete por
// comida del plan. Los números se asignan en el orden de las líneas, que es el orden en que se guardan.
export function useStorePacks({ householdId, today, lines, chosen, foods, dishes, stock }: Inputs) {
  const needs = useMealNeeds(householdId, today)
  const [reveals, setReveals] = useState<Record<string, number>>({})

  const proposals = useMemo<Record<string, ProposedPack[]>>(() => {
    if (!lines || !needs || !foods || !dishes) return {}
    const catalog = { foods: new Map(foods.map((food) => [food.id, food])), dishes: new Map(dishes.map((dish) => [dish.id, dish])) }
    return Object.fromEntries(
      lines
        .filter((line) => line.butcher && destinationOf(line, chosen) === 'freezer')
        .map((line) => [line.itemId, proposePacks({ needs, catalog, foodId: line.foodId, purchaseDate: today, quantity: line.grams }).packs]),
    )
  }, [lines, chosen, needs, foods, dishes, today])
  const { draftsOf, setDrafts } = usePackDraft(proposals)

  // Líneas con paquetes a la vista, con su número y los pesos escritos.
  const byLine = new Map<string, LinePacks>()
  const taken = new Set((stock ?? []).flatMap((item) => (item.pack ? [item.pack.no] : [])))
  for (const line of lines ?? []) {
    if (!(line.itemId in proposals)) continue
    const drafts = draftsOf(line.itemId)
    if (drafts.length === 0) continue
    // Sin contestar qué pasa con lo que sobra se guarda un paquete más: su número cuenta para la línea siguiente.
    const numbers = freeNumbers(taken, draftsToSave(drafts, line.grams).length)
    numbers.forEach((no) => taken.add(no))
    byLine.set(line.itemId, { drafts, numbers, reveal: reveals[line.itemId] ?? 0 })
  }

  // Lo que se manda a `add_stock` para esa línea, o null si se guarda sin paquetes.
  const inputsFor = (line: StoreLine): StockPackInput[] | null => {
    const packs = byLine.get(line.itemId)
    return packs ? toPackInputs(draftsToSave(packs.drafts, line.grams)) : null
  }
  // Las líneas cuyos pesos no valen (sin peso o por encima de lo comprado); las despliega para que se vean.
  const revealInvalid = (): string[] => {
    const invalid = (lines ?? []).filter((line) => {
      const packs = byLine.get(line.itemId)
      return packs !== undefined && !packsAreValid(packs.drafts, line.grams)
    })
    if (invalid.length > 0) setReveals((now) => Object.fromEntries([...Object.entries(now), ...invalid.map((line) => [line.itemId, (now[line.itemId] ?? 0) + 1])]))
    return invalid.map((line) => line.itemId)
  }

  return { packsOf: (line: StoreLine): LinePacks | undefined => byLine.get(line.itemId), setDrafts, inputsFor, revealInvalid }
}
