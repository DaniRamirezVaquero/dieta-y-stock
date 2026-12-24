import type { ReaderExtra } from '@/lib/readerReport'

// Cuánto se puede alejar una comida de lo planificado sin que cuente como salirse del plan. Un extra hasta esto tampoco.
export const PLAN_MARGIN_KCAL = 150

export const beyondMargin = (kcal: number): boolean => Math.round(Math.abs(kcal)) > PLAN_MARGIN_KCAL

// Los extras que sacan del plan; sin cifras no se puede decir que sean pequeños.
export const offExtras = (extras: readonly ReaderExtra[]): ReaderExtra[] => extras.filter((extra) => extra.macros === null || beyondMargin(extra.macros.kcal))
