import { allFoods, type Catalog, type ImportDraft } from '@/lib/dietImport'
import { formatNumber } from '@/lib/nutrition'
import { InfoBlock } from './InfoBlock'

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
    <InfoBlock title="Café con leche del desayuno" where="Por persona y desayuno. Se cambia en «Elige tus opciones», al guardar.">
      <p className="text-body break-words tabular-nums">{parts.join(' · ')}</p>
    </InfoBlock>
  )
}
