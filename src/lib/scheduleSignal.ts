// Señal «el plan o la dieta han cambiado»: la app vuelve a subir las necesidades de las comidas (MealNeedsSync).
const signal = new EventTarget()
const PLAN_CHANGED = 'plan-changed'

export const markPlanChanged = (): void => {
  signal.dispatchEvent(new Event(PLAN_CHANGED))
}

// Devuelve la función que quita el oyente.
export function onPlanChanged(listener: () => void): () => void {
  signal.addEventListener(PLAN_CHANGED, listener)
  return () => signal.removeEventListener(PLAN_CHANGED, listener)
}
