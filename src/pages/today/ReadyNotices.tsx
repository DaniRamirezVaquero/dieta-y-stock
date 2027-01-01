import { CookingPot } from 'lucide-react'
import { Notice } from '@/components/Notice'
import { formatDecimal } from '@/lib/decimal'
import type { ReadyDish, ReadyOption } from '@/lib/readyDishes'
import { LOCATION_IN } from '@/lib/stockView'
import { cn } from '@/lib/utils'
import { ROUTES, stockItemPath, stockLocationPath } from '@/routes/paths'

// Con un solo envase lleva a él; con varios en un sitio, a ese sitio; si no, a todo el stock.
function readyPath({ itemIds, locations }: ReadyDish): string {
  if (itemIds.length === 1) return stockItemPath(itemIds[0])
  return locations.length === 1 ? stockLocationPath(locations[0]) : ROUTES.stock
}

const servingsText = (servings: number) => `${formatDecimal(servings)} ${servings <= 1 ? 'ración' : 'raciones'}`

function readyText(dish: ReadyDish, named: boolean): { title: string; detail?: string } {
  const where = dish.locations.map((location) => LOCATION_IN[location]).join(' y ')
  const text = dish.enough
    ? `Ya está hecho: ${servingsText(dish.servings)} ${where}`
    : `Hay ${servingsText(dish.servings)} y ${dish.eaters === 1 ? 'no llega para una' : `coméis ${dish.eaters}: no llega para todos`}`
  // Con el nombre delante no se repiten los dos puntos: «Lentejas: ya está hecho, 2 raciones en la nevera».
  const title = named ? `${dish.dishName}: ${text.charAt(0).toLowerCase()}${text.slice(1).replace('hecho:', 'hecho,')}` : text
  return dish.enough ? { title } : { title, detail: `${where.charAt(0).toUpperCase()}${where.slice(1)}` }
}

// Las raciones preparadas de una opción, en su ficha de cocina.
export function ReadyNotices({ option, className }: { option: ReadyOption | undefined; className?: string }) {
  if (!option || option.dishes.length === 0) return null
  return (
    <div className={cn('flex flex-col divide-y divide-border', className)}>
      {option.dishes.map((dish) => (
        <Notice
          key={dish.dishId}
          icon={CookingPot}
          level="note"
          to={readyPath(dish)}
          {...readyText(dish, option.dishCount > 1)}
          className="py-3"
        />
      ))}
    </div>
  )
}
