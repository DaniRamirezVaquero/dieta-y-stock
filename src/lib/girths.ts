import type { Measurement } from '@/lib/profiles'

// Fase 43 C: la lista cerrada de perímetros (pecho, bíceps, cuádriceps, glúteo, cadera y cintura), en el orden en que
// se enseñan en el formulario y en el asistente de revisión. No se añaden cuello, antebrazo ni gemelo.
export type GirthKey = 'waistCm' | 'hipCm' | 'chestCm' | 'gluteCm' | 'bicepsRightCm' | 'bicepsLeftCm' | 'quadRightCm' | 'quadLeftCm'

export const GIRTH_FIELDS: ReadonlyArray<{ key: GirthKey; label: string }> = [
  { key: 'waistCm', label: 'Cintura' },
  { key: 'hipCm', label: 'Cadera' },
  { key: 'chestCm', label: 'Pecho' },
  { key: 'gluteCm', label: 'Glúteo' },
  { key: 'bicepsRightCm', label: 'Bíceps D' },
  { key: 'bicepsLeftCm', label: 'Bíceps I' },
  { key: 'quadRightCm', label: 'Cuádriceps D' },
  { key: 'quadLeftCm', label: 'Cuádriceps I' },
]

// ¿Trae alguna medida de perímetro? Define los días de «revisión» de la serie de perímetros.
export const hasGirths = (measurement: Measurement): boolean => GIRTH_FIELDS.some(({ key }) => measurement[key] !== null)
