import { useContext, useEffect, useState } from 'react'
import { AuthContext } from '@/auth/authContext'
import { ChoiceInput } from '@/components/ChoiceInput'
import { Card, CardTitle } from '@/components/ui/card'
import type { Catalog, ImportDraft } from '@/lib/dietImport'
import { equivalentsOf, type FoodSwap } from '@/lib/foodEquivalence'
import { fetchFoodSwaps, saveFoodSwap } from '@/lib/foodSwaps'
import { formatNumber } from '@/lib/nutrition'
import { fetchStock, type StockItem } from '@/lib/stock'
import { availableByFood } from '@/lib/stockView'

type Loaded = { stock: StockItem[]; swaps: FoodSwap[] }
type Row = { foodId: string; name: string; useId: string; useName: string; grams: number; frozen: boolean }

// Alimentos de la casa que usa el borrador (sus líneas y los platos reutilizados).
function usedFoodIds(draft: ImportDraft, catalog: Catalog): Set<string> {
  const text = JSON.stringify([draft.slots, draft.newDishes])
  const reused = new Set(
    catalog.dishes.filter((dish) => draft.reusedDishIds.includes(dish.id)).flatMap((dish) => dish.ingredients.map((item) => item.foodId)),
  )
  return new Set(catalog.foods.filter((food) => reused.has(food.id) || text.includes(food.id)).map((food) => food.id))
}

function equivalentRows(draft: ImportDraft, catalog: Catalog, { stock, swaps }: Loaded): Row[] {
  const available = availableByFood(stock)
  const used = usedFoodIds(draft, catalog)
  return catalog.foods.flatMap((food) => {
    if (!used.has(food.id)) return []
    const best = equivalentsOf(food, catalog.foods)
      .filter((other) => (available.get(other.id) ?? 0) > 0)
      .sort((a, b) => (available.get(b.id) ?? 0) - (available.get(a.id) ?? 0))[0]
    if (!best) return []
    const grams = available.get(best.id) ?? 0
    // Lo ya decidido no se vuelve a preguntar (un rechazo, mientras no haya más que entonces).
    const decision = swaps.find((swap) => swap.foodId === food.id)
    if (decision && (decision.accepted || (decision.useFoodId === best.id && grams <= decision.rejectedGrams))) return []
    const frozen = stock.some((item) => item.foodId === best.id && item.location === 'freezer')
    return [{ foodId: food.id, name: food.name, useId: best.id, useName: best.name, grams, frozen }]
  })
}

// Mejora 87: una casilla por alimento de la dieta del que hay un equivalente en casa. Sin ninguno, no sale nada.
export function EquivalentsReview({ draft, catalog }: { draft: ImportDraft; catalog: Catalog }) {
  const auth = useContext(AuthContext)
  const householdId = auth?.status === 'signedIn' ? auth.membership?.householdId : undefined
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [chosen, setChosen] = useState<Record<string, boolean>>({})
  const [error, setError] = useState<string | null>(null)
  const grouped = catalog.foods.some((food) => food.equivalenceGroup)

  useEffect(() => {
    if (!householdId || !grouped) return
    let ignore = false
    Promise.all([fetchStock(householdId), fetchFoodSwaps(householdId)])
      .then(([stock, swaps]) => {
        if (!ignore && stock.data && swaps.data) setLoaded({ stock: stock.data, swaps: swaps.data })
      })
      .catch(() => undefined)
    return () => {
      ignore = true
    }
  }, [householdId, grouped])

  const rows = loaded ? equivalentRows(draft, catalog, loaded) : []
  if (!householdId || rows.length === 0) return null

  async function toggle(household: string, row: Row, use: boolean) {
    setChosen((now) => ({ ...now, [row.foodId]: use }))
    setError(null)
    const saved = await saveFoodSwap(household, row.foodId, row.useId, use, row.grams)
    if (!saved.error) return
    setChosen((now) => ({ ...now, [row.foodId]: !use }))
    setError(saved.error.message)
  }

  return (
    <Card>
      <CardTitle>Ya hay en casa en otra forma</CardTitle>
      <ul className="flex flex-col">
        {rows.map((row) => (
          <li key={row.foodId}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 py-1">
              <ChoiceInput type="checkbox" checked={chosen[row.foodId] ?? false} onChange={() => void toggle(householdId, row, !chosen[row.foodId])} />
              <span className="min-w-0 break-words text-body tabular-nums">
                Usar {row.useName}
                {row.frozen ? ' (congelado)' : ''} por {row.name}
                <span className="block text-label font-normal text-muted-foreground">Hay {formatNumber(row.grams, 0)} g</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
    </Card>
  )
}
