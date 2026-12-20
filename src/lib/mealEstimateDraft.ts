import { parseDecimal } from '@/lib/decimal'
import type { EstimateSource, MealLog } from '@/lib/mealLogs'
import { formatNumber, scaleMacros, type Macros } from '@/lib/nutrition'
import { LIMITS, TEXT_MAX } from '../../supabase/functions/_shared/mealEstimate.ts'

// El borrador de la app nunca produce `sizes` (eso es «a ojo») ni `agente` (solo entra por el MCP, fase 26 A5).
export type DraftSource = Exclude<EstimateSource, 'sizes' | 'agente'>
export type EstimateField = 'kcal' | 'protein' | 'carbs' | 'fat'

// Lo que una persona tiene escrito en «¿Qué comiste?»: los números son lo del input (texto), `source` de dónde vienen
// (null = sin cifras) y `panel` si tiene abierto el paso a paso de la app de Gemini.
export type EstimateDraft = {
  text: string
  kcal: string
  protein: string
  carbs: string
  fat: string
  source: DraftSource | null
  panel: boolean
}

export const EMPTY_DRAFT: EstimateDraft = { text: '', kcal: '', protein: '', carbs: '', fat: '', source: null, panel: false }

export const isEmptyDraft = (draft: EstimateDraft): boolean =>
  draft.text.trim() === '' && draft.kcal === '' && draft.protein === '' && draft.carbs === '' && draft.fat === '' && !draft.panel

export const setText = (draft: EstimateDraft, text: string): EstimateDraft => ({ ...draft, text: text.slice(0, TEXT_MAX) })

// Tocar un número después de la IA (o escribirlo sin ella) lo hace «a mano».
export const editField = (draft: EstimateDraft, field: EstimateField, value: string): EstimateDraft => ({
  ...draft,
  [field]: value,
  source: 'manual',
})

// «Escribir las kcal»: enseña los cuatro campos sin IA.
export const startWriting = (draft: EstimateDraft): EstimateDraft => ({ ...draft, source: draft.source ?? 'manual' })

const NUMBERS = { kcal: '', protein: '', carbs: '', fat: '' }

// Quita la estimación y vuelve a los tamaños; el texto se queda.
export const clearEstimate = (draft: EstimateDraft): EstimateDraft => ({ ...draft, ...NUMBERS, source: null, panel: false })

export function applyEstimate(draft: EstimateDraft, macros: Macros, source: DraftSource, description?: string | null): EstimateDraft {
  const text = draft.text.trim() === '' && description ? description.slice(0, TEXT_MAX) : draft.text
  return {
    text,
    kcal: formatNumber(macros.kcal, 0),
    protein: formatNumber(macros.protein),
    carbs: formatNumber(macros.carbs),
    fat: formatNumber(macros.fat),
    source,
    panel: false,
  }
}

const clamp = (value: number, max: number): number => Math.min(max, Math.max(0, value))
const round1 = (value: number): number => Math.round(value * 10) / 10

// Las kcal y macros que cuentan: null sin kcal válidas. Con las kcal y algún macro vacío, el vacío sale de escalar lo
// planificado a esas kcal (sin plan, 0); lo escrito manda.
export function draftMacros(draft: EstimateDraft, planned: Macros | null): Macros | null {
  const kcal = parseDecimal(draft.kcal)
  if (kcal === null || kcal <= 0) return null
  const factor = planned && planned.kcal > 0 ? kcal / planned.kcal : 0
  const scaled = planned ? scaleMacros(planned, factor) : { kcal, protein: 0, carbs: 0, fat: 0 }
  const macro = (field: 'protein' | 'carbs' | 'fat'): number => {
    const typed = parseDecimal(draft[field])
    return round1(clamp(typed !== null && typed >= 0 ? typed : scaled[field], LIMITS[field]))
  }
  return { kcal: Math.round(clamp(kcal, LIMITS.kcal)), protein: macro('protein'), carbs: macro('carbs'), fat: macro('fat') }
}

export const draftSource = (draft: EstimateDraft): DraftSource => draft.source ?? 'manual'

export type LogEstimate = NonNullable<MealLog['estimate']>

// Lo que se guarda con el registro: con cifras, el texto y su origen; con solo texto, los tamaños con el texto.
export function logEstimate(draft: EstimateDraft, hasMacros: boolean): LogEstimate | undefined {
  const text = draft.text.trim().slice(0, TEXT_MAX)
  if (hasMacros) return { text: text === '' ? null : text, source: draftSource(draft) }
  return text === '' ? undefined : { text, source: 'sizes' }
}

// Para editar lo ya guardado.
export function draftFromLog(log: MealLog): EstimateDraft {
  const { estimate, macros } = log
  if (!estimate) return EMPTY_DRAFT
  const text = estimate.text ?? ''
  if (estimate.source === 'sizes' || !macros) return { ...EMPTY_DRAFT, text }
  // Lo estimado por el agente, al editarlo en la app, pasa a «a mano»: el borrador no puede volver a producir `agente`.
  return applyEstimate({ ...EMPTY_DRAFT, text }, macros, estimate.source === 'agente' ? 'manual' : estimate.source)
}
