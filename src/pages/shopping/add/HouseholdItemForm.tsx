import { Plus } from 'lucide-react'
import { useId, useState } from 'react'
import { QuantityStepper } from '@/components/QuantityStepper'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { STORE_LABEL, type StoreKind } from '@/lib/catalogLabels'
import { DEFAULT_HOUSEHOLD_UNIT, HOUSEHOLD_UNITS, householdUnit } from '@/lib/householdUnits'
import { createHouseholdItem } from '@/lib/householdItems'
import { readLastStore, rememberStore } from '@/lib/lastStore'
import { cn } from '@/lib/utils'

// «Otra cosa de casa» solo se compra en Mercadona o en otro sitio.
type HomeStore = Extract<StoreKind, 'mercadona' | 'other'>
const HOME_STORES: readonly HomeStore[] = ['mercadona', 'other']
const STORE_OPTIONS = HOME_STORES.map((value) => ({ value, label: STORE_LABEL[value] }))

type HouseholdItemFormProps = {
  householdId: string
  // Lo que se guarda como nombre; vacío = no se puede añadir aún.
  name: string
  // Producto de Mercadona al que se vincula (también en lo que no es comida).
  productId?: string | null
  initialQuantity?: number | null
  initialUnit?: string | null
  // Con el producto ya creado: quien lo pinta recarga la lista y cierra el paso.
  onAdded: (foodId: string, name: string) => void
}

// Tienda, unidad y cantidad de un producto de casa nuevo, y el botón que lo apunta en la lista.
export function HouseholdItemForm({ householdId, name, productId = null, initialQuantity = null, initialUnit = null, onAdded }: HouseholdItemFormProps) {
  const errorId = useId()
  const [store, setStore] = useState<HomeStore>(() => readLastStore(HOME_STORES, 'mercadona') as HomeStore)
  const [unit, setUnit] = useState(() => householdUnit(initialUnit)?.key ?? DEFAULT_HOUSEHOLD_UNIT)
  const [quantity, setQuantity] = useState(initialQuantity ?? 1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const unitDef = householdUnit(unit) ?? HOUSEHOLD_UNITS[0]

  async function add() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const { data, error: failed } = await createHouseholdItem(householdId, { name, unit, store, productId, quantity })
      if (failed) return setError(failed.message)
      rememberStore(store)
      onAdded(data, name)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3" aria-busy={busy}>
      <Segmented label="Dónde lo compras" showLabel options={STORE_OPTIONS} value={store} onChange={setStore} />
      <div role="group" aria-label="Unidad" className="flex flex-col gap-1.5">
        <span className="text-label">Unidad</span>
        <div className="flex flex-wrap gap-1.5">
          {HOUSEHOLD_UNITS.map((candidate) => (
            <button
              key={candidate.key}
              type="button"
              aria-pressed={candidate.key === unit}
              onClick={() => setUnit(candidate.key)}
              className={cn(
                'min-h-11 min-w-11 rounded-inner border border-border bg-background px-3 text-body font-[650] text-muted-foreground outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring',
                candidate.key === unit && 'border-primary bg-primary text-primary-foreground',
              )}
            >
              {candidate.singular}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-label">Cuánto comprar</span>
        <QuantityStepper
          label="Cuánto comprar"
          value={quantity}
          unit={quantity === 1 ? unitDef.singular : unitDef.plural}
          step={unit === 'kg' || unit === 'l' ? 0.5 : 1}
          onChange={setQuantity}
        />
      </div>
      <p className="text-label font-normal text-muted-foreground">Sin macros. En Stock › Hogar sale como «hay / no hay».</p>
      {error && (
        <p id={errorId} role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      <Button type="button" disabled={busy || name.trim() === ''} aria-describedby={error ? errorId : undefined} onClick={() => void add()}>
        <Plus strokeWidth={1.9} aria-hidden />
        Añadir a la lista
      </Button>
    </div>
  )
}
