import type { MealType } from '@/lib/dietLabels'

export type JustConfirmed = { date: string; meal: MealType; userIds: string[] }

// Lo que dura el recado: si «Hoy» tarda más en abrirse, ya no hay gesto que hacer.
const FRESH_MS = 15_000

let mark: (JustConfirmed & { at: number }) | null = null

// El formulario lo apunta al guardar; «Hoy», al abrirse, hace el gesto en esa tarjeta (issue 109).
export function markConfirmed(value: JustConfirmed) {
  mark = { ...value, at: Date.now() }
}

export function peekConfirmed(date: string): JustConfirmed | null {
  return mark && mark.date === date && Date.now() - mark.at < FRESH_MS ? mark : null
}

export function clearConfirmed() {
  mark = null
}
