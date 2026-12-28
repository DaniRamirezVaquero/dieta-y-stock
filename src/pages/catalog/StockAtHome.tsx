import { ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { backFrom } from '@/components/useBackTarget'
import { fetchFood } from '@/lib/foods'
import { fetchStock } from '@/lib/stock'
import { groupByFood, groupPlaceText, groupQuantity, type FoodStockGroup } from '@/lib/stockView'
import { foodPath, stockFoodPath } from '@/routes/paths'

// Lo que hay en casa de este alimento, con el paso a su stock. Si no hay o no carga, no se pinta nada.
export function StockAtHome({ householdId, foodId }: { householdId: string; foodId: string }) {
  const [group, setGroup] = useState<FoodStockGroup | null>(null)

  useEffect(() => {
    let ignore = false
    Promise.all([fetchStock(householdId), fetchFood(foodId)])
      .then(([stock, food]) => {
        if (ignore || !stock.data || !food.data) return
        setGroup(groupByFood(stock.data, new Map([[foodId, food.data]])).find((item) => item.foodId === foodId) ?? null)
      })
      .catch(() => {})
    return () => {
      ignore = true
    }
  }, [householdId, foodId])

  if (!group) return null
  const quantity = groupQuantity(group)
  return (
    <Link
      to={stockFoodPath(foodId)}
      state={backFrom(foodPath(foodId), group.name)}
      className="flex min-h-11 items-center justify-between gap-2 rounded-card bg-card px-3 py-2 text-body shadow-recipiente focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring dark:ring-1 dark:ring-border"
    >
      <span className="min-w-0 tabular-nums [overflow-wrap:anywhere]">
        <span className="font-[650]">En casa: {quantity.primary}</span>
        {quantity.secondary && <span className="text-label font-normal text-muted-foreground"> ({quantity.secondary})</span>}
        <span className="text-muted-foreground"> · {groupPlaceText(group)}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
    </Link>
  )
}
