import { useState } from 'react'
import type { MealType } from '@/lib/dietLabels'

type State = { key: string; initial: MealType | null; toggled: Partial<Record<MealType, boolean>> }

// Qué comidas de «Hoy» están desplegadas. Empieza abierta solo `initial` (la de «Ahora» o la pedida en la dirección) y
// se fija al estar el día listo: si «Ahora» cambia después, no se mueve nada. Lo que la persona toca manda. Al cambiar
// `key` (el día o la comida pedida) se recalcula. El estado es local y no se guarda.
export function useOpenMeals(key: string, ready: boolean, initial: MealType | null) {
  const [state, setState] = useState<State | null>(null)
  if (ready && state?.key !== key) setState({ key, initial, toggled: {} })
  const current = state?.key === key ? state : null

  const isOpen = (meal: MealType) => current?.toggled[meal] ?? current?.initial === meal
  const toggle = (meal: MealType) =>
    setState((previous) =>
      previous?.key === key ? { ...previous, toggled: { ...previous.toggled, [meal]: !isOpen(meal) } } : previous,
    )
  return { isOpen, toggle }
}
