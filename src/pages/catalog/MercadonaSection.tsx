import { Link2, Pencil, ScanBarcode, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { MercadonaPicker } from '@/components/MercadonaPicker'
import { ProductThumb } from '@/components/ProductThumb'
import { Button } from '@/components/ui/button'
import type { FoodDraft } from '@/lib/foods'
import { productFormatText } from '@/lib/mercadonaFormat'
import { ExtraProducts } from './ExtraProducts'
import { macrosSummary, type useMercadonaProduct } from './useMercadonaProduct'

type MercadonaSectionProps = {
  draft: FoodDraft
  mercadona: ReturnType<typeof useMercadonaProduct>
  // Con la casa y un alimento ya guardado, se pueden añadir más productos que sirvan (fase 34 C).
  householdId?: string
}

// Vincula el alimento a un producto de Mercadona. Todo cambia el borrador: se guarda con «Guardar». Solo se pinta con la
// ficha abierta: en el paso de búsqueda por nombre, Mercadona ya sale en la lista.
export function MercadonaSection({ draft, mercadona, householdId }: MercadonaSectionProps) {
  const product = draft.mercadonaProduct
  const [picking, setPicking] = useState(false)
  // Al cerrar el buscador sin elegir, el foco vuelve al botón que lo abrió.
  const reopen = useRef<HTMLButtonElement>(null)
  const refocus = useRef(false)
  useEffect(() => {
    if (picking || !refocus.current) return
    refocus.current = false
    reopen.current?.focus()
  }, [picking])
  const { macros: status, formatNotice, formatBlocker: blocker } = mercadona

  return (
    <div className="flex flex-col gap-3">
      {(product || picking) && (
        <h2 tabIndex={-1} className="text-section outline-none">
          Producto de Mercadona
        </h2>
      )}
      {product && !picking ? (
        <>
          <div className="flex items-center gap-2">
            <ProductThumb url={product.thumbnailUrl} />
            <div className="flex min-w-0 flex-1 flex-col">
              <p className="text-body font-semibold">{product.name}</p>
              <p className="text-body tabular-nums text-muted-foreground">{productFormatText(product)}</p>
            </div>
            <Button ref={reopen} type="button" size="icon" variant="ghost" aria-label="Cambiar producto" onClick={() => setPicking(true)}>
              <Pencil strokeWidth={1.9} aria-hidden />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label="Quitar producto"
              onClick={mercadona.unlink}
            >
              <X strokeWidth={1.9} aria-hidden />
            </Button>
          </div>
          <Button
            type="button"
            variant="outline"
            className="self-start"
            disabled={blocker !== null}
            onClick={mercadona.applyPurchaseFormat}
          >
            Usar como formato de compra
          </Button>
          {mercadona.byWeight ? (
            <p className="text-body text-muted-foreground">Se pide al peso: el producto es solo una referencia.</p>
          ) : (
            <Button type="button" variant="outline" className="self-start" onClick={() => mercadona.setByWeight(true)}>
              Pedir al peso
            </Button>
          )}
          {blocker && <p className="text-label font-normal text-muted-foreground">{blocker}</p>}
          {householdId && draft.id && (
            <ExtraProducts
              key={`${draft.id}:${product.id}`}
              householdId={householdId}
              foodId={draft.id}
              preferredId={product.id}
              initial={draft.extraProducts ?? []}
              foodName={draft.name}
            />
          )}
          <div role="status" className="empty:hidden">
            {formatNotice && <p className="text-body text-muted-foreground">{formatNotice}</p>}
          </div>
          {status?.kind === 'confirm' ? (
            <div className="flex flex-col gap-2 rounded-inner bg-secondary p-3">
              <p className="text-body">
                Ya hay macros escritos.{' '}
                {status.approx ? `No tenemos los del producto exacto; los de ${status.approx} son` : 'El producto trae'}: {macrosSummary(status.macros)}.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => mercadona.applyMacros(status.productId, status.macros, status.approx)}>
                  Sustituir
                </Button>
                <Button type="button" variant="ghost" onClick={mercadona.dismissMacros}>
                  Mantener
                </Button>
              </div>
            </div>
          ) : (
            status?.kind !== 'done' && (
              <Button type="button" variant="outline" className="self-start" disabled={status?.kind === 'loading'} onClick={() => void mercadona.bringMacros(product)}>
                <ScanBarcode className="size-5" strokeWidth={1.9} aria-hidden />
                Traer macros del producto
              </Button>
            )
          )}
          <div role="status" className="empty:hidden">
            {status?.kind === 'loading' && <p className="text-body text-muted-foreground">Buscando los macros…</p>}
            {status?.kind === 'done' && (
              <p className="text-body text-muted-foreground">
                {status.approx
                  ? `Macros por 100 g de ${status.approx}, no del producto exacto (Open Food Facts no los tiene): ${status.summary}. Revísalos antes de guardar.`
                  : `Macros por 100 g de Open Food Facts: ${status.summary}. Revísalos antes de guardar.`}
              </p>
            )}
          </div>
          {status?.kind === 'error' && (
            <p role="alert" className="text-body text-destructive">
              {status.message}
            </p>
          )}
        </>
      ) : picking ? (
        <>
          <MercadonaPicker
            suggestions={[]}
            selectedId={product?.id ?? null}
            onChoose={(chosen) => {
              setPicking(false)
              mercadona.choose(chosen)
            }}
            initialQuery={draft.name}
            label="Productos"
          />
          <Button
            type="button"
            variant="ghost"
            className="self-start"
            onClick={() => {
              refocus.current = true
              setPicking(false)
            }}
          >
            {product ? 'Dejar el producto que tenía' : 'No es de Mercadona'}
          </Button>
        </>
      ) : (
        <Button ref={reopen} type="button" variant="ghost" className="min-h-11 self-start" onClick={() => setPicking(true)}>
          <Link2 className="size-5" strokeWidth={1.9} aria-hidden />
          Vincular a Mercadona
        </Button>
      )}
    </div>
  )
}
