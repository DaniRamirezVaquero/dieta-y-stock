import { useEffect, useState } from 'react'
import { isValidISODate, todayISO } from '@/lib/dates'
import type { ImportDraft } from '@/lib/dietImport'
import type { DietSummary } from '@/lib/diets'
import { countMealsMovingToNewDiet, fetchChosenMeals, startDateError, type ChosenMeal } from '@/lib/dietValidity'

// Comidas elegidas en «Plan» que pasarían a la dieta del borrador. 0 mientras carga, si falla o sin fecha válida.
export function useHiddenChoices(householdId: string | undefined, draft: ImportDraft | null, diets: DietSummary[]): number {
  const startsOn = draft?.startsOn ?? ''
  const valid = isValidISODate(startsOn) && startDateError(startsOn, '', diets) === null
  const today = todayISO()
  const from = valid ? (startsOn > today ? startsOn : today) : null
  // Se guarda con su «desde»: una respuesta atrasada no vale para la fecha de ahora.
  const [loaded, setLoaded] = useState<{ from: string; meals: ChosenMeal[] } | null>(null)

  useEffect(() => {
    if (!householdId || !from) return
    let ignore = false
    void fetchChosenMeals(householdId, from).then(({ data }) => {
      if (!ignore && data) setLoaded({ from, meals: data })
    })
    return () => {
      ignore = true
    }
  }, [householdId, from])

  if (!draft || !from || loaded?.from !== from) return 0
  return countMealsMovingToNewDiet(loaded.meals, draft, today, diets)
}
