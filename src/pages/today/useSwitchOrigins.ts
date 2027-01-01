import { useState } from 'react'
import type { MealType } from '@/lib/dietLabels'
import type { SwitchOrigin } from '@/lib/switchKcal'

type Origins = Partial<Record<MealType, SwitchOrigin>>

// La opción que había en cada comida antes del primer cambio, solo mientras se mira ese día (issue 303).
export function useSwitchOrigins(date: string) {
  const [state, setState] = useState<{ date: string; origins: Origins }>({ date, origins: {} })
  if (state.date !== date) setState({ date, origins: {} })
  return {
    originOf: (meal: MealType) => (state.date === date ? state.origins[meal] : undefined),
    remember: (meal: MealType, origin: SwitchOrigin) =>
      setState((current) =>
        current.origins[meal] ? current : { ...current, origins: { ...current.origins, [meal]: origin } },
      ),
  }
}
