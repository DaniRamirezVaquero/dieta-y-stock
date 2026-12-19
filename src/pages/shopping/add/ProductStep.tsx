import { Link2, House, Utensils } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { productFormatText, type MercadonaProduct } from '@/lib/mercadonaFormat'
import { HouseholdItemForm } from './HouseholdItemForm'

type ProductStepProps = {
  householdId: string
  product: MercadonaProduct
  quantity: number | null
  unit: string | null
  onAdded: (foodId: string, name: string) => void
  // «Es un alimento»: sigue por la pantalla de macros con el producto ya elegido.
  onFood: () => void
}

// Un producto de Mercadona que no hay que comerse: se apunta como producto de casa, con su foto y formato.
export function ProductStep({ householdId, product, quantity, unit, onAdded, onFood }: ProductStepProps) {
  const format = productFormatText(product)
  return (
    <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
      <div className="flex flex-wrap gap-1.5">
        <Badge>
          <House className="size-3.5" strokeWidth={1.9} aria-hidden />
          Producto de casa
        </Badge>
        <Badge className="max-w-full">
          <Link2 className="size-3.5 shrink-0" strokeWidth={1.9} aria-hidden />
          <span className="truncate">Mercadona{format ? ` · ${format}` : ''}</span>
        </Badge>
      </div>
      <HouseholdItemForm
        householdId={householdId}
        name={product.name}
        productId={product.id}
        initialQuantity={quantity}
        initialUnit={unit}
        onAdded={onAdded}
      />
      <Button type="button" variant="ghost" className="min-h-11 self-start text-primary" onClick={onFood}>
        <Utensils strokeWidth={1.9} aria-hidden />
        Es un alimento
      </Button>
    </div>
  )
}
