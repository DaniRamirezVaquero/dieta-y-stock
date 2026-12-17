import { useCallback, useState } from 'react'
import { ALREADY_CONFIRMED, NOT_FOUND } from '@/lib/catalogErrors'
import type { MealType } from '@/lib/dietLabels'
import type { FreeSizeChange } from '@/lib/freeMeal'
import { confirmMeal, replaceMealConfirmation, undoMealConfirmation, type AwaySize } from '@/lib/mealLogs'

// Otro móvil cambió la comida entre medias: lo que se ve está viejo, hay que recargar el día.
const STALE = new Set([ALREADY_CONFIRMED, NOT_FOUND])

// Guarda el tamaño de una comida libre de una persona con la RPC que toque (marcar, cambiar o volver a «Normal»).
export function useFreeMealSize(householdId: string, date: string, meal: MealType, onSaved: () => void) {
  // Lo elegido: la píldora cambia al instante y se queda hasta que llega el día recargado (`settle`).
  const [pending, setPending] = useState<Record<string, AwaySize>>({})
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // `size` null = lo que se guarda no es un tamaño (una estimación). Devuelve si se guardó.
  const choose = async (userId: string, change: FreeSizeChange, size: AwaySize | null): Promise<boolean> => {
    if (saving !== null || change.kind === 'none') return false
    setSaving(userId)
    setError(null)
    setPending(size ? { [userId]: size } : {})
    const input = { date, meal, logs: change.kind === 'undo' ? [] : [change.log], lines: [], cooked: null }
    const result =
      change.kind === 'confirm'
        ? await confirmMeal(householdId, input)
        : change.kind === 'replace'
          ? await replaceMealConfirmation(householdId, input)
          : await undoMealConfirmation(householdId, date, meal, userId)
    setSaving(null)
    if (result.error) {
      // Vuelve la píldora anterior.
      setPending({})
      setError(result.error.message)
      if (STALE.has(result.error.message)) onSaved()
      return false
    }
    onSaved()
    return true
  }

  const settle = useCallback(() => setPending({}), [])

  return { choose, settle, pending, saving, error }
}
