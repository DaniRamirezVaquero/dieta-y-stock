import { ChevronLeft, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useState } from 'react'
import type { ItemKind } from '@/components/KindCards'
import { Button } from '@/components/ui/button'
import type { Food } from '@/lib/foods'
import { markHouseholdMissing } from '@/lib/householdItems'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import type { FoodPrefill } from '@/lib/productDraft'
import type { QuantityQuery } from '@/lib/quantityQuery'
import { useKeyboardViewport } from '@/lib/useKeyboardViewport'
import { AddFoodToList } from '../AddFoodToList'
import { ManualStep } from './ManualStep'
import { ProductStep } from './ProductStep'
import { SearchStep } from './SearchStep'
import { SHEET_MOTION, SHEET_OVERLAY } from '@/components/motion'

// Desde dónde se abre la hoja: el buscador, un alimento ya creado (vuelve de la pantalla de macros) o «Crear a mano».
export type AddStart =
  | { kind: 'search'; notice?: string }
  | { kind: 'food'; foodId: string; error?: string }
  | { kind: 'manual'; name: string; choice: ItemKind | null }

type Step =
  | { kind: 'search' }
  | { kind: 'food'; foodId: string }
  | { kind: 'product'; product: MercadonaProduct; query: QuantityQuery }
  | { kind: 'manual'; name: string; choice: ItemKind | null; query: QuantityQuery | null }

const MAX_SHEET_HEIGHT = 640
const TITLES: Record<Step['kind'], string> = { search: 'Añadir a la lista', food: 'Añadir un alimento', product: 'Añadir producto', manual: 'Crear a mano' }
const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase('es') + text.slice(1)

type AddSheetProps = {
  householdId: string
  open: boolean
  start: AddStart
  // Todos los alimentos de la casa, también los productos de casa.
  foods: readonly Food[]
  listWeek: string
  onFoodAdded: () => Promise<void>
  onHouseholdAdded: (foodId: string) => Promise<void>
  // Sigue por la pantalla de macros (la hoja se esconde mientras tanto).
  onCreateFood: (prefill: FoodPrefill) => void
  onClose: () => void
}

// El «+» de la compra: una hoja con el buscador (casa → tus alimentos → Mercadona → «Crear a mano»), la cantidad
// separada de lo escrito («2 packs de agua») y los pasos para apuntar un producto de casa o un alimento.
export function AddSheet({ householdId, open, start, foods, listWeek, onFoodAdded, onHouseholdAdded, onCreateFood, onClose }: AddSheetProps) {
  const [step, setStep] = useState<Step>(() => (start.kind === 'manual' ? { ...start, query: null } : start))
  const [text, setText] = useState('')
  const [notice, setNotice] = useState<string | null>(start.kind === 'search' ? (start.notice ?? null) : null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const keyboard = useKeyboardViewport(open && step.kind === 'search')

  function backToSearch(message: string | null) {
    setStep({ kind: 'search' })
    setText('')
    setNotice(message)
    setError(null)
  }

  async function addExisting(food: Food, parsed: QuantityQuery) {
    if (busy) return
    setBusy(true)
    setNotice(null)
    setError(null)
    try {
      const { error: failed } = await markHouseholdMissing(householdId, food.id, parsed.quantity ?? undefined)
      if (failed) return setError(`${food.name}: ${failed.message}`)
      // La lista recarga por detrás: el aviso no la espera.
      void onHouseholdAdded(food.id)
      backToSearch(`«${food.name}» está en la lista.`)
    } finally {
      setBusy(false)
    }
  }

  function added(foodId: string, name: string) {
    void onHouseholdAdded(foodId)
    backToSearch(`«${name}» está en la lista.`)
  }

  const fixed = step.kind === 'search'
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={SHEET_OVERLAY} />
        <Dialog.Content
          aria-describedby={undefined}
          className={`${SHEET_MOTION} fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] max-w-[560px] flex-col gap-3 rounded-t-sheet bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-flotante ${fixed ? 'h-[min(85dvh,640px)]' : ''}`}
          style={fixed && keyboard ? { bottom: keyboard.bottom, height: Math.min(keyboard.height, MAX_SHEET_HEIGHT), maxHeight: keyboard.height } : undefined}
        >
          <div className="flex items-center gap-2">
            {step.kind !== 'search' && (
              <Button type="button" size="icon" variant="outline" aria-label="Volver al buscador" onClick={() => backToSearch(null)}>
                <ChevronLeft strokeWidth={1.9} aria-hidden />
              </Button>
            )}
            <Dialog.Title className="min-w-0 flex-1 text-section break-words">{step.kind === 'product' ? step.product.name : TITLES[step.kind]}</Dialog.Title>
            <Dialog.Close asChild>
              <Button type="button" size="icon" variant="outline" aria-label="Cerrar">
                <X strokeWidth={1.9} aria-hidden />
              </Button>
            </Dialog.Close>
          </div>
          {step.kind === 'search' && (
            <>
              {(notice || error) && (
                <div aria-live="polite">
                  {notice && <p className="text-body font-semibold">{notice}</p>}
                  {error && (
                    <p role="alert" className="text-body text-destructive">
                      {error}
                    </p>
                  )}
                </div>
              )}
              <SearchStep
                text={text}
                onText={(next) => {
                  setText(next)
                  setNotice(null)
                  setError(null)
                }}
                foods={foods}
                busy={busy}
                onHouseItem={(food, parsed) => void addExisting(food, parsed)}
                onFood={(food) => setStep({ kind: 'food', foodId: food.id })}
                onProduct={(product, query) => setStep({ kind: 'product', product, query })}
                onManual={(query) => setStep({ kind: 'manual', name: capitalize(query.query), choice: null, query })}
              />
            </>
          )}
          {step.kind === 'product' && (
            <ProductStep
              householdId={householdId}
              product={step.product}
              quantity={step.query.quantity}
              unit={step.query.unit}
              onAdded={added}
              onFood={() => onCreateFood({ name: step.product.name, product: step.product })}
            />
          )}
          {step.kind === 'manual' && (
            <ManualStep
              householdId={householdId}
              initialName={step.name}
              initialChoice={step.choice}
              quantity={step.query?.quantity ?? null}
              unit={step.query?.unit ?? null}
              onAdded={added}
              onFood={(name) => onCreateFood({ name })}
            />
          )}
          {step.kind === 'food' && (
            <div className="min-h-0 overflow-y-auto">
              <AddFoodToList
                householdId={householdId}
                foods={foods.filter((food) => !food.household)}
                listWeek={listWeek}
                initialFoodId={step.foodId}
                initialError={start.kind === 'food' && start.foodId === step.foodId ? start.error : undefined}
                onAdded={onFoodAdded}
                onCreateFood={(prefill) => onCreateFood(prefill)}
              />
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
