import { useRef, useState } from 'react'
import {
  createFood,
  pendingFoodId,
  recoverPendingFood,
  toPendingFood,
  type Food,
  type PendingFood,
  type SaveFoodInput,
} from '@/lib/foods'
import type { FoodPrefill } from '@/lib/productDraft'
import type { FailureDetail } from '@/lib/result'

type UseNewFood = {
  // El alimento ya existe: se añade a los que se pueden elegir.
  onFood: (food: Food) => void
  // Creado desde la fila `key`: queda elegido en ella.
  onCreated: (key: string, food: Food) => void
  // Se vuelve al formulario, creado o no.
  onClose: (key: string) => void
}

// Alimento nuevo pedido desde un desplegable (identificado por `key`): se crea sin salir y sin perder lo escrito.
export function useNewFood(householdId: string, { onFood, onCreated, onClose }: UseNewFood) {
  // Fila desde la que se está creando; null = se ve el formulario de la opción.
  const [creating, setCreating] = useState<string | null>(null)
  // Con qué arranca el formulario del alimento: lo buscado en el desplegable o el producto elegido.
  const [prefill, setPrefill] = useState<FoodPrefill>({ name: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<FailureDetail | null>(null)
  const pending = useRef<PendingFood | null>(null)
  // Cada apertura o cierre cambia de número: un guardado que acaba tarde no toca el formulario de ahora.
  const session = useRef(0)

  const close = (key: string) => {
    session.current += 1
    setBusy(false)
    pending.current = null
    setCreating(null)
    onClose(key)
  }

  const start = (key: string, next: FoodPrefill = { name: '' }) => {
    setPrefill(next)
    session.current += 1
    pending.current = null
    setError(null)
    setCreating(key)
  }

  // Con un alimento ya guardado (falló su lectura), se intenta traer a la lista para no perderlo.
  const cancel = () => {
    if (creating === null) return
    const saved = pending.current
    close(creating)
    void recoverPendingFood(saved).then((food) => food && onFood(food))
  }

  const save = async (input: SaveFoodInput) => {
    const key = creating
    if (key === null || busy) return
    setBusy(true)
    const mine = session.current
    const result = await createFood(householdId, input, pendingFoodId(pending.current, key, input))
    // Se ha salido mientras guardaba: el alimento queda en la lista, sin elegirlo en ninguna fila.
    if (mine !== session.current) {
      const food = result.food ?? (await recoverPendingFood(toPendingFood(key, input, result.savedId)))
      if (food) onFood(food)
      return
    }
    pending.current = toPendingFood(key, input, result.savedId)
    setBusy(false)
    if (result.error || !result.food) {
      setError(result.error)
      return
    }
    onFood(result.food)
    onCreated(key, result.food)
    close(key)
  }

  return { creating: creating !== null, prefill, busy, error, start, cancel, save }
}
