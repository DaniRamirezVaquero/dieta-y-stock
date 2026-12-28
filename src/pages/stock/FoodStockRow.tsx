import { Eye } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ProductThumb } from '@/components/ProductThumb'
import { Badge } from '@/components/ui/badge'
import type { StockQuantity } from '@/lib/stockView'
import { QuantityAmount } from './QuantityAmount'

export const FOOD_THUMB_SIZE = 64

type FoodStockRowProps = {
  to: string
  name: string
  // «nevera y congelador · 1 abierto».
  places: string
  quantity: StockQuantity
  thumbnailUrl: string | null
  // El alimento se usa a ojo por envase: la fila lo dice.
  byEye?: boolean
  // El abierto que corre prisa, si lo hay.
  urgent?: ReactNode
}

// Recipiente de un alimento: foto, nombre y sitios a la izquierda, total a la derecha. El enlace ocupa toda la fila.
export function FoodStockRow({ to, name, places, quantity, thumbnailUrl, byEye = false, urgent }: FoodStockRowProps) {
  return (
    <li className="rounded-card bg-card shadow-recipiente dark:ring-1 dark:ring-border">
      <Link
        to={to}
        className="flex min-h-12 items-center gap-3 rounded-card p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
      >
        <ProductThumb url={thumbnailUrl} size={FOOD_THUMB_SIZE} fallback="icon" />
        <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
          <span className="text-body font-[650]">{name}</span>
          <span className="text-label font-normal text-muted-foreground">{places}</span>
          {urgent}
          {byEye && (
            <Badge>
              <Eye aria-hidden />A ojo
            </Badge>
          )}
        </span>
        <span className="pr-1">
          <QuantityAmount quantity={quantity} />
        </span>
      </Link>
    </li>
  )
}
