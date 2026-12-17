import { Card } from '@/components/ui/card'
import { allFoods, type Catalog, type ImportDraft } from '@/lib/dietImport'
import { formatNumber } from '@/lib/nutrition'

// El café con leche que se va a guardar con la dieta: cuenta en las kcal y en la compra, así que se ve antes.
export function DrinkReview({ draft, catalog }: { draft: ImportDraft; catalog: Catalog }) {
  const drink = draft.breakfastDrink
  if (!drink || !draft.slots.some((slot) => slot.meal === 'breakfast' && !slot.isFree)) return null
  const foods = allFoods(draft, catalog)
  const nameOf = (id: string | null) => foods.find((food) => food.id === id)?.name
  const milk = nameOf(drink.milkFoodId)
  const coffee = nameOf(drink.coffeeFoodId)
  const parts = [milk && `${formatNumber(drink.milkGrams)} g de ${milk}`, coffee].filter(Boolean)
  if (parts.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-section">Café con leche del desayuno</h2>
      <Card className="gap-1.5 p-3.5">
        <p className="text-body break-words tabular-nums">{parts.join(' · ')}</p>
        <p className="text-label font-normal text-muted-foreground">
          Por persona y desayuno. Al guardar puedes cambiarlo.
        </p>
      </Card>
    </section>
  )
}
