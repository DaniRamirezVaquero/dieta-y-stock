import { useEffect, useState } from 'react'
import { addDays } from '@/lib/dates'
import { NEEDS_HORIZON_DAYS, type MealNeed } from '@/lib/mealNeeds'
import { fetchMealNeeds, withOptionNames } from '@/lib/mealNeedsSync'
import { onNeedsSynced } from '@/lib/scheduleSignal'

// Las comidas de la casa de los próximos días, de donde salen los paquetes propuestos. Los paquetes son una ayuda: si no
// cargan, no se proponen (null) y el alimento se guarda como siempre, sin tapar la pantalla con un error.
export function useMealNeeds(householdId: string | null, today: string): MealNeed[] | null {
  const [loaded, setLoaded] = useState<{ key: string; needs: MealNeed[] } | null>(null)
  const key = `${householdId}|${today}`

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    fetchMealNeeds(householdId, today, addDays(today, NEEDS_HORIZON_DAYS))
      .then((result) => {
        if (!ignore && result.data) setLoaded({ key, needs: result.data })
      })
      .catch(() => undefined)
    return () => {
      ignore = true
    }
  }, [householdId, today, key])

  // El nombre de la opción no viene del servidor: lo pone el cálculo que sincroniza (issue 286). Si la pantalla se
  // abrió antes de que terminara, se le pone a lo ya leído en cuanto termina, sin volver a consultar.
  useEffect(() => {
    if (!householdId) return
    return onNeedsSynced(() =>
      setLoaded((current) => {
        if (!current || current.key !== key) return current
        const needs = withOptionNames(householdId, current.needs)
        return needs === current.needs ? current : { key, needs }
      }),
    )
  }, [householdId, key])

  return loaded?.key === key ? loaded.needs : null
}
