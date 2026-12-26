import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardDescription } from '@/components/ui/card'
import { STORE_LABEL } from '@/lib/catalogLabels'
import { matchFoods } from '@/lib/foodAppearances'
import type { Food } from '@/lib/foods'
import { formatWanted, wantedQuantity } from '@/lib/householdUnits'
import { ROUTES } from '@/routes/paths'
import { HouseholdRow } from './HouseholdRow'
import type { StockData } from './useStockData'

const COLLATOR = new Intl.Collator('es')

// Los productos de casa (los que no son comida), por nombre y filtrados por lo escrito.
function householdProducts(data: StockData, query: string): Food[] {
  const all = [...data.foods.values()].filter((food) => food.household).sort((a, b) => COLLATOR.compare(a.name, b.name))
  return query === '' ? all : matchFoods(all, query)
}

function subtitleOf(food: Food, data: StockData, have: boolean): string {
  if (have) return STORE_LABEL[food.store]
  const wanted = wantedQuantity(food.householdUnit, data.presence.get(food.id))
  return wanted ? `En la lista · ${formatWanted(wanted)}` : 'En la lista'
}

type HouseholdStockProps = {
  data: StockData
  query: string
  busy: ReadonlySet<string>
  onHave: (food: Food, have: boolean) => void
}

// Stock › Hogar: sin sitios ni cantidades, solo si hay o no hay. «No hay» lo apunta en la lista de la compra.
export function HouseholdStock({ data, query, busy, onHave }: HouseholdStockProps) {
  const foods = householdProducts(data, query)
  if (foods.length === 0) {
    return (
      <Card>
        <CardDescription>
          {query !== '' ? `No tienes «${query}» en casa.` : 'Aún no hay productos de casa. Apúntalos desde la lista de la compra y saldrán aquí.'}
        </CardDescription>
        <Button asChild variant="outline">
          <Link to={ROUTES.shopping}>Ir a la compra</Link>
        </Button>
      </Card>
    )
  }
  return (
    <>
      <ul aria-label="Productos de casa" className="flex flex-col gap-2">
        {foods.map((food) => {
          const have = data.presence.get(food.id)?.inStock === true
          return (
            <HouseholdRow
              key={food.id}
              name={food.name}
              subtitle={subtitleOf(food, data, have)}
              have={have}
              busy={busy.has(food.id)}
              onChange={(next) => onHave(food, next)}
            />
          )
        })}
      </ul>
      <p className="px-1 text-label font-normal text-muted-foreground">Marcar «No hay» lo añade a la lista de la compra.</p>
    </>
  )
}
