import { useEffect, useState } from 'react'
import { addDays } from '@/lib/dates'
import { NEEDS_HORIZON_DAYS, type MealNeed } from '@/lib/mealNeeds'
import { fetchMealNeeds } from '@/lib/mealNeedsSync'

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

  return loaded?.key === key ? loaded.needs : null
}
