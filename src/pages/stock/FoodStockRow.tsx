import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ProductThumb } from '@/components/ProductThumb'
import type { StockQuantity } from '@/lib/stockView'
import { QuantityAmount } from './QuantityAmount'

export const FOOD_THUMB_SIZE = 56

type FoodStockRowProps = {
  to: string
  name: string
  // «1 abierto · 2 cerrados», o buscando «Nevera 270 g · Congelador 900 g».
  envelopes: string
  quantity: StockQuantity
  thumbnailUrl: string | null
  // «y 900 g en el congelador», con el icono de ese sitio.
  elsewhere?: { text: string; icon: LucideIcon } | null
  // El abierto que corre prisa, si lo hay.
  urgent?: ReactNode
}

// Recipiente de un alimento: foto, nombre y envases a la izquierda, lo que hay a la derecha. El enlace ocupa toda la fila.
export function FoodStockRow({ to, name, envelopes, quantity, thumbnailUrl, elsewhere, urgent }: FoodStockRowProps) {
  const Icon = elsewhere?.icon
  return (
    <li className="rounded-card bg-card shadow-recipiente dark:ring-1 dark:ring-border">
      <Link
        to={to}
        className="flex min-h-12 items-center gap-3 rounded-card p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
      >
        <ProductThumb url={thumbnailUrl} size={FOOD_THUMB_SIZE} fallback="icon" />
        <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
          <span className="text-body font-[650] break-words">{name}</span>
          <span className="text-label font-normal tabular-nums text-muted-foreground">{envelopes}</span>
          {urgent}
          {elsewhere && Icon && (
            <span className="flex items-start gap-1 text-label font-normal tabular-nums text-muted-foreground">
              <Icon className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.9} aria-hidden />
              <span className="min-w-0">{elsewhere.text}</span>
            </span>
          )}
        </span>
        <span className="pr-1">
          <QuantityAmount quantity={quantity} />
        </span>
      </Link>
    </li>
  )
}
