import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { MercadonaPicker } from '@/components/MercadonaPicker'
import { ProductThumb } from '@/components/ProductThumb'
import { Button } from '@/components/ui/button'
import { addFoodProduct, removeFoodProduct } from '@/lib/foodProducts'
import { productFormatText, type MercadonaProduct } from '@/lib/mercadonaFormat'

type ExtraProductsProps = {
  householdId: string
  foodId: string
  // El producto preferido de la ficha (no se repite como «también sirve»).
  preferredId: string
  initial: readonly MercadonaProduct[]
  foodName: string
}

// Fase 34 C. Otros productos que también valen como este alimento (otra marca, otro formato): el ticket los reconoce y
// la lista no pide otro habiendo uno en casa. Se escriben al momento, no con «Guardar»: son un vínculo, no la ficha.
export function ExtraProducts({ householdId, foodId, preferredId, initial, foodName }: ExtraProductsProps) {
  const [extras, setExtras] = useState<readonly MercadonaProduct[]>(initial)
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function add(product: MercadonaProduct) {
    setPicking(false)
    if (product.id === preferredId || extras.some((extra) => extra.id === product.id)) return
    setBusy(true)
    setError(null)
    const result = await addFoodProduct(householdId, foodId, product.id)
    setBusy(false)
    if (result.error) setError(result.error.message)
    else setExtras((current) => [...current, product])
  }

  async function remove(product: MercadonaProduct) {
    setBusy(true)
    setError(null)
    const result = await removeFoodProduct(householdId, foodId, product.id)
    setBusy(false)
    if (result.error) setError(result.error.message)
    else setExtras((current) => current.filter((extra) => extra.id !== product.id))
  }

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-label">También sirven</h3>
      {extras.length === 0 && !picking && (
        <p className="text-body text-muted-foreground">
          Otra marca o formato que cuente como este alimento: el ticket lo reconoce y la lista no pide otro si ya lo tienes.
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {extras.map((product) => (
          <li key={product.id} className="flex items-center gap-2">
            <ProductThumb url={product.thumbnailUrl} />
            <div className="flex min-w-0 flex-1 flex-col">
              <p className="text-body font-semibold">{product.name}</p>
              <p className="text-body tabular-nums text-muted-foreground">{productFormatText(product)}</p>
            </div>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              disabled={busy}
              aria-label={`Quitar ${product.name}`}
              onClick={() => void remove(product)}
            >
              <X strokeWidth={1.9} aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
      {picking ? (
        <>
          <MercadonaPicker suggestions={[]} selectedId={null} onChoose={(chosen) => void add(chosen)} initialQuery={foodName} label="Otro producto" />
          <Button type="button" variant="ghost" className="self-start" onClick={() => setPicking(false)}>
            Cancelar
          </Button>
        </>
      ) : (
        <Button type="button" variant="outline" className="self-start" disabled={busy} onClick={() => setPicking(true)}>
          <Plus className="size-5" strokeWidth={1.9} aria-hidden />
          Añadir otro producto
        </Button>
      )}
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
