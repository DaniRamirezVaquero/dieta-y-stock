import { Clock, Eye } from 'lucide-react'
import type { ReactNode } from 'react'
import { SwapContent } from '@/components/SwapContent'
import { Card } from '@/components/ui/card'
import type { StorageLocation } from '@/lib/catalogLabels'
import type { Food } from '@/lib/foods'
import { spoilState, type FoodStockGroup } from '@/lib/stockView'
import { foodAmount, foodAmountText, isUrgent } from './foodAmount'
import { FOOD_LOCATION_ORDER, fromText } from './locationView'

// El aviso habla de lo que antes caduca: los abiertos con la misma fecha límite.
function warningText(group: FoodStockGroup, food: Food, today: string): string | null {
  const urgent = group.items.flatMap((item) => {
    if (!isUrgent(item, food, today)) return []
    const { deadline } = spoilState(item, food.openDays, today)
    return deadline === null ? [] : [{ item, deadline }]
  })
  if (urgent.length === 0) return null
  const first = urgent.map((entry) => entry.deadline).sort()[0]
  const items = urgent.filter((entry) => entry.deadline === first).map((entry) => entry.item)
  const places: StorageLocation[] = FOOD_LOCATION_ORDER.filter((where) => items.some((item) => item.location === where))
  // Con todo en un sitio ya lo dice la cabecera.
  const where = group.locations.length > 1 ? ` ${fromText(places)}` : ''
  const amount = foodAmountText(group, food, items)
  const byPack = food.stockMode === 'by_pack'
  const [one, many] = items.every((item) => item.thawedOn) ? ['descongelado', 'descongelados'] : ['abierto', 'abiertos']
  const what = byPack ? `lo ${one}${where} (${amount})` : `los ${amount} ${many}${where}`
  if (first < today) {
    const What = what.charAt(0).toUpperCase() + what.slice(1)
    return `${What} ya ${byPack ? 'pasó' : 'pasaron'} su fecha.`
  }
  return first === today ? `Gasta hoy ${what}: es su último día.` : `Gasta ${what}: mañana es su último día.`
}

// El total en casa, como protagonista de la ficha, y debajo lo que hay que saber antes de usarlo.
export function FoodTotal({ group, food, today, children }: { group: FoodStockGroup; food: Food; today: string; children?: ReactNode }) {
  const amount = foodAmount(group, food)
  const [value, ...unit] = amount.primary.split(' ')
  const warning = warningText(group, food, today)
  return (
    <Card className={children ? 'overflow-hidden' : undefined}>
      <p data-testid="food-total" className="text-[44px] leading-none font-extrabold tracking-[-0.03em] tabular-nums">
        <SwapContent swapKey={`${amount.primary}|${amount.secondary}`}>
          {value}
          {unit.length > 0 && <small className="text-[18px] font-[650] tracking-normal text-muted-foreground"> {unit.join(' ')}</small>}
          {amount.secondary && (
            <small className="text-label font-normal tracking-normal text-muted-foreground"> · {amount.secondary}</small>
          )}
        </SwapContent>
      </p>
      {warning && (
        <div role="note" className="flex gap-2 rounded-inner bg-warning-soft px-3 py-2.5 font-semibold text-warning-foreground">
          <Clock className="size-5 shrink-0 text-warning" strokeWidth={1.9} aria-hidden />
          <p className="min-w-0 flex-1">{warning}</p>
        </div>
      )}
      {food.stockMode === 'by_pack' && (
        <p className="flex items-center gap-1.5 text-muted-foreground">
          <Eye className="size-4 shrink-0" strokeWidth={1.9} aria-hidden />
          Se gasta a ojo: solo baja con «Se acabó».
        </p>
      )}
      {children}
    </Card>
  )
}
