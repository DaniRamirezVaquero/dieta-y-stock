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

// «Ya está subido lo que lleva cada comida»: lo que cuenta el servidor sobre ello (lo que falta comprar) ha cambiado.
const NEEDS_SYNCED = 'needs-synced'

export const markNeedsSynced = (): void => {
  signal.dispatchEvent(new Event(NEEDS_SYNCED))
}

export function onNeedsSynced(listener: () => void): () => void {
  signal.addEventListener(NEEDS_SYNCED, listener)
  return () => signal.removeEventListener(NEEDS_SYNCED, listener)
}
