import { CheckboxRow } from '@/components/CheckboxRow'
import { Card, CardTitle } from '@/components/ui/card'
import { daysBetween, todayISO } from '@/lib/dates'
import type { StockItem } from '@/lib/stock'
import { stockQuantityText } from '@/lib/stockView'
import { pluralizeUnit } from '@/lib/text'
import type { DayView } from './useDayPortions'

// «cerrado», «abierto hoy» o «abierto hace 4 días»: para distinguir envases del mismo alimento.
function openedText(item: StockItem): string {
  if (item.openedOn === null) return 'cerrado'
  const days = daysBetween(item.openedOn, todayISO())
  return days <= 0 ? 'abierto hoy' : `abierto hace ${pluralizeUnit(days, 'día')}`
}

type Props = {
  items: StockItem[]
  catalog: DayView['catalog']
  checked: ReadonlySet<string>
  onChange: (itemId: string, checked: boolean) => void
}

export function FreezeCard({ items, catalog, checked, onChange }: Props) {
  return (
    <Card>
      <CardTitle>¿Congelas lo fresco?</CardTitle>
      <div className="flex flex-col">
        {items.map((item) => {
          const food = item.foodId ? catalog.foods.get(item.foodId) : undefined
          const name = item.foodId ? (food?.name ?? 'Alimento') : (catalog.dishes.get(item.dishId ?? '')?.name ?? 'Plato')
          return (
            <CheckboxRow
              key={item.id}
              label={`${name} · ${stockQuantityText(item, food)} · ${openedText(item)}`}
              checked={checked.has(item.id)}
              onChange={(value) => onChange(item.id, value)}
            />
          )
        })}
      </div>
    </Card>
  )
}
