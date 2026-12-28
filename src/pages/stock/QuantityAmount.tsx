import type { StockQuantity } from '@/lib/stockView'

// La cantidad de una fila: la cifra que manda y, debajo en pequeño, la secundaria si la hay
// (los gramos de lo que va por unidades; la equivalencia de compra de lo que se pesa).
export function QuantityAmount({ quantity }: { quantity: StockQuantity }) {
  return (
    <span className="flex shrink-0 flex-col items-end tabular-nums">
      <span className="text-quantity whitespace-nowrap">{quantity.primary}</span>
      {quantity.secondary && (
        <span className="text-label font-normal whitespace-nowrap text-muted-foreground">{quantity.secondary}</span>
      )}
    </span>
  )
}
