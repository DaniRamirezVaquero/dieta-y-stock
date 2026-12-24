import { useState } from 'react'
import { CheckboxRow } from '@/components/CheckboxRow'
import { Card, CardTitle } from '@/components/ui/card'
import { daysBetween, todayISO } from '@/lib/dates'
import type { StockItem } from '@/lib/stock'
import { stockQuantityText } from '@/lib/stockView'
import { asksIfThawed } from '@/lib/thawYield'
import { pluralizeUnit } from '@/lib/text'
import { RefreezeQuestion } from '../stock/RefreezeQuestion'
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
  // `thawed`: se ha descongelado del todo y al congelarlo rinde el 100 % (mejora 88).
  onChange: (itemId: string, checked: boolean, thawed?: boolean) => void
}

export function FreezeCard({ items, catalog, checked, onChange }: Props) {
  // Marcado pero sin contestar aún: no cuenta como marcado, así que no se congela.
  const [asking, setAsking] = useState<string | null>(null)
  return (
    <Card>
      <CardTitle>¿Congelas lo fresco?</CardTitle>
      <div className="flex flex-col">
        {items.map((item) => {
          const food = item.foodId ? catalog.foods.get(item.foodId) : undefined
          const name = item.foodId ? (food?.name ?? 'Alimento') : (catalog.dishes.get(item.dishId ?? '')?.name ?? 'Plato')
          return (
            <div key={item.id} className="flex flex-col gap-1">
              <CheckboxRow
                label={`${name} · ${stockQuantityText(item, food)} · ${openedText(item)}`}
                checked={checked.has(item.id) || asking === item.id}
                onChange={(value) => {
                  if (value && asksIfThawed(item, food, 'freezer')) return setAsking(item.id)
                  if (asking === item.id) setAsking(null)
                  onChange(item.id, value)
                }}
              />
              {asking === item.id && (
                <RefreezeQuestion
                  onAnswer={(thawed) => {
                    setAsking(null)
                    onChange(item.id, true, thawed)
                  }}
                  onCancel={() => setAsking(null)}
                />
              )}
            </div>
          )
        })}
      </div>
    </Card>
  )
}
