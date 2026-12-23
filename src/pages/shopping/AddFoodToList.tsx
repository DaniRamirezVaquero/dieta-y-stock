import { useMemo, useState } from 'react'
import { AmountWithUnit } from '@/components/AmountWithUnit'
import { FoodSearchSelect } from '@/components/FoodSearchSelect'
import { Button } from '@/components/ui/button'
import { parseAmount } from '@/lib/fractions'
import type { Food } from '@/lib/foods'
import { addShoppingExtra } from '@/lib/shoppingExtrasData'
import { amountUnits, extraGrams } from '@/lib/shoppingExtras'
import type { OnCreateFood } from './useShoppingNewFood'

type AddFoodToListProps = {
  householdId: string
  // Alimentos del catálogo (sin productos de casa).
  foods: Food[]
  // Lunes de la lista en que se añade (desde esa semana cuenta).
  listWeek: string
  // Alimento con el que arranca (el elegido en el buscador o el recién creado).
  initialFoodId?: string
  // Falló apuntarlo al crearlo: el alimento ya existe y solo queda añadirlo.
  initialError?: string
  // Se llama con el alimento ya guardado: la lista recarga lo añadido a mano.
  onAdded: () => Promise<void>
  onCreateFood: OnCreateFood
}

type Outcome = { kind: 'added'; text: string } | { kind: 'error'; message: string }

const AMOUNT_ERROR_ID = 'add-food-amount-error'

// Añade un alimento del catálogo a la lista con cantidad o «a ojo», sin pasar por la dieta. Se queda abierto
// para añadir varios seguidos.
export function AddFoodToList({ householdId, foods, listWeek, initialFoodId = '', initialError, onAdded, onCreateFood }: AddFoodToListProps) {
  const [foodId, setFoodId] = useState(initialFoodId)
  const [amountText, setAmountText] = useState('1')
  const [unitKey, setUnitKey] = useState('')
  const [amountError, setAmountError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<Outcome | null>(initialError ? { kind: 'error', message: initialError } : null)

  const sorted = useMemo(() => [...foods].sort((a, b) => a.name.localeCompare(b.name, 'es')), [foods])
  const food = foods.find((candidate) => candidate.id === foodId) ?? null
  const units = useMemo(() => (food ? amountUnits(food) : []), [food])
  const unit = units.find((candidate) => candidate.key === unitKey) ?? units[0] ?? null

  function chooseFood(id: string) {
    setFoodId(id)
    setUnitKey('')
    setAmountError(null)
    setOutcome(null)
  }

  async function add() {
    if (busy || !food || !unit) return
    const grams = extraGrams(unit.grams === null ? null : parseAmount(amountText), unit)
    if (grams === 'invalid') return setAmountError('Escribe una cantidad mayor que 0.')
    setAmountError(null)
    setBusy(true)
    setOutcome(null)
    try {
      const { error } = await addShoppingExtra(householdId, food.id, listWeek, grams)
      if (error) return setOutcome({ kind: 'error', message: error.message })
      // La lista recarga por detrás: el aviso no la espera.
      void onAdded()
      setOutcome({ kind: 'added', text: `${food.name} · ${unit.grams === null ? 'a ojo' : `${amountText.trim()} ${unit.label}`}` })
      setFoodId('')
      setUnitKey('')
      setAmountText('1')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3" aria-busy={busy}>
      <FoodSearchSelect
        label="Alimento"
        value={foodId}
        placeholder="Elige un alimento"
        foods={sorted}
        onChange={chooseFood}
        onCreate={(prefill) => onCreateFood(prefill, (created) => chooseFood(created.id))}
      />
      {food && unit && (
        <>
          <AmountWithUnit
            label="Cantidad"
            value={amountText}
            unit={unit}
            units={units}
            errorId={amountError ? AMOUNT_ERROR_ID : undefined}
            onUnitChange={setUnitKey}
            onChange={setAmountText}
          />
          {amountError && (
            <p id={AMOUNT_ERROR_ID} role="alert" className="text-label text-destructive">
              {amountError}
            </p>
          )}
          <Button type="button" disabled={busy} onClick={() => void add()}>
            Añadir a la lista
          </Button>
        </>
      )}
      <div aria-live="polite" className="empty:hidden">
        {outcome?.kind === 'added' && <p className="text-body font-semibold">«{outcome.text}» está en la lista.</p>}
        {outcome?.kind === 'error' && (
          <p role="alert" className="text-body text-destructive">
            {outcome.message}
          </p>
        )}
      </div>
    </div>
  )
}
