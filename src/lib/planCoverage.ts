import type { Macros } from '@/lib/nutrition'

// En kcal el margen es más ancho y solo se informa.
export const PLAN_KCAL_GAP_PCT = 10

// Las kcal que le faltan al plan para el objetivo, a la decena; null si no pasan del 10 %.
export function planKcalGap(planned: Macros, target: Macros): number | null {
  const gap = target.kcal - planned.kcal
  // Multiplicando se evita que la coma flotante cuele el 10 % justo.
  if (target.kcal <= 0 || gap * 100 <= target.kcal * PLAN_KCAL_GAP_PCT) return null
  return Math.round(gap / 10) * 10
}
