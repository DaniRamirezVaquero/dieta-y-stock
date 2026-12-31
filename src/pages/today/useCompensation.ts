import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Compensation } from '@/lib/compensation'
import { markCompensationShown, saveCompensation } from '@/lib/compensationData'
import type { CompensationRecord } from '@/lib/compensationRecord'
import { compensationState, mergeCompensation, undoMeals, type CompensationState } from '@/lib/compensationState'
import type { MealType } from '@/lib/dietLabels'
import { useAppNow } from './useAppNow'
import type { DayState } from './useDayPortions'

export type CompensationActions = CompensationState & {
  busy: boolean
  error: string | null
  // `chosen`: la propuesta con la cena ligera elegida. false si no se ha podido guardar.
  accept: (chosen?: Compensation) => Promise<boolean>
  // false si no se ha podido guardar.
  reject: () => Promise<boolean>
  // Vuelve a ofrecer lo rechazado («Deshacer» de «Hoy no»).
  undoReject: () => Promise<boolean>
  undoMeal: (meal: MealType) => Promise<void>
  undoAll: () => Promise<void>
}

type Patch = Partial<Pick<CompensationRecord, 'choice' | 'compensation'>>

// La compensación de `userId` (quien tiene la sesión) en el día cargado; null hasta que carga. Al guardar recarga el día.
export function useCompensation(day: DayState, householdId: string | null, userId: string | null, date: string): CompensationActions | null {
  const now = useAppNow()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const state = useMemo(
    () => (day.status === 'ready' && userId ? compensationState(day, userId, date, now) : null),
    [day, userId, date, now],
  )
  const reload = day.status === 'ready' ? day.reload : null

  const unseen = state !== null && state.record === null && (state.offer !== null || state.uncompensatedKcal > 0)
  useEffect(() => {
    if (unseen && householdId && userId) void markCompensationShown(householdId, userId, date)
  }, [unseen, householdId, userId, date])

  const save = useCallback(
    async (patch: Patch) => {
      if (!householdId || !userId) return false
      setBusy(true)
      const result = await saveCompensation(householdId, userId, date, patch)
      setBusy(false)
      setError(result.error?.message ?? null)
      if (!result.error) reload?.()
      return !result.error
    },
    [householdId, userId, date, reload],
  )

  if (!state) return null
  const undo = async (meals: MealType[]) => {
    if (!state.accepted) return
    const compensation = undoMeals(state.accepted, meals.filter((meal) => state.undoable.includes(meal)))
    await save({ compensation, ...(compensation ? {} : { choice: null }) })
  }
  return {
    ...state,
    busy,
    error,
    accept: async (chosen) => {
      const offer = state.offer && (chosen ?? state.offer)
      return offer ? save({ choice: 'accepted', compensation: mergeCompensation(state.accepted, offer) }) : false
    },
    reject: () => save({ choice: 'rejected' }),
    undoReject: () => save({ choice: null }),
    undoMeal: (meal) => undo([meal]),
    undoAll: () => undo(state.undoable),
  }
}
