import { useEffect, useRef, useState } from 'react'
import { MercadonaPicker } from '@/components/MercadonaPicker'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { addHouseholdItem } from '@/lib/householdItems'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'

type AddHouseholdItemProps = {
  householdId: string
  // Se llama con el producto ya apuntado: la lista recarga sus productos de casa y su «hay / no hay».
  onAdded: (foodId: string) => Promise<void>
  // Dentro de «Añadir a la lista»: sin su tarjeta ni su título, y el «Hecho» es el de fuera.
  bare?: boolean
  onClose: () => void
}

// Buscador de Mercadona para apuntar cosas de la casa que no vienen de la dieta (papel higiénico, detergente…).
// Se queda abierto para apuntar varias seguidas; cada una queda en la lista y en Stock como «hay / no hay».
export function AddHouseholdItem({ householdId, onAdded, bare = false, onClose }: AddHouseholdItemProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  // El último producto tocado: se marca en el mismo toque, sin esperar a que se guarde.
  const [picked, setPicked] = useState<MercadonaProduct | null>(null)
  const [added, setAdded] = useState<MercadonaProduct | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Lo que se está guardando: otro producto puede entrar mientras tanto, el mismo no se manda dos veces.
  const inFlight = useRef(new Set<string>())
  const [saving, setSaving] = useState(0)

  useEffect(() => {
    rootRef.current?.querySelector('input')?.focus({ preventScroll: true })
  }, [])

  async function add(product: MercadonaProduct) {
    setPicked(product)
    if (inFlight.current.has(product.id)) return
    inFlight.current.add(product.id)
    setSaving((now) => now + 1)
    setAdded(null)
    setError(null)
    try {
      const { data, error: failed } = await addHouseholdItem(householdId, product.id)
      if (failed) {
        setPicked((now) => (now?.id === product.id ? null : now))
        setError(`${product.name}: ${failed.message}`)
        return
      }
      setAdded(product)
      // La lista recarga por detrás: el aviso no la espera.
      void onAdded(data)
    } finally {
      inFlight.current.delete(product.id)
      setSaving((now) => now - 1)
    }
  }

  const body = (
    <>
      <CardDescription>
        Cosas de casa que no vienen de la dieta, como papel higiénico. Quedan apuntadas en Stock como «hay / no hay».
      </CardDescription>
      <MercadonaPicker
        suggestions={[]}
        selectedId={picked?.id ?? null}
        onChoose={(product) => void add(product)}
        label="Productos de Mercadona"
      />
      <div aria-live="polite" className="empty:hidden">
        {added && <p className="text-body font-semibold">«{added.name}» está en la lista.</p>}
        {error && (
          <p role="alert" className="text-body text-destructive">
            {error}
          </p>
        )}
      </div>
    </>
  )
  if (bare) {
    return (
      <div ref={rootRef} aria-busy={saving > 0} className="flex flex-col gap-3">
        {body}
      </div>
    )
  }
  return (
    <Card ref={rootRef} aria-busy={saving > 0}>
      <CardTitle>Añadir a la lista</CardTitle>
      {body}
      <Button type="button" variant="outline" onClick={onClose}>
        Hecho
      </Button>
    </Card>
  )
}
