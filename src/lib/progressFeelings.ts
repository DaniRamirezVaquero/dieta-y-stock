// Fase 99: las tres preguntas de «Cómo ha ido» y sus niveles. Sin acceso a datos (lo usa también la vista del lector).
export const NOTE_MAX = 1000
export type Level = 1 | 2 | 3
export const FEELINGS = [
  { key: 'hunger', label: 'Hambre', levels: { 1: 'Poca', 2: 'Normal', 3: 'Mucha' } },
  { key: 'energy', label: 'Energía', levels: { 1: 'Baja', 2: 'Normal', 3: 'Alta' } },
  { key: 'digestion', label: 'Digestión', levels: { 1: 'Mala', 2: 'Normal', 3: 'Buena' } },
] as const
export type FeelingKey = (typeof FEELINGS)[number]['key']

export type ReviewAnswers = { hunger: Level | null; energy: Level | null; digestion: Level | null; note: string | null }
export type ProgressReview = ReviewAnswers & { reviewedOn: string }

export const EMPTY_ANSWERS: ReviewAnswers = { hunger: null, energy: null, digestion: null, note: null }

export const isAnswered = (review: ReviewAnswers): boolean =>
  review.hunger !== null || review.energy !== null || review.digestion !== null || Boolean(review.note)

// «mucha», para «La otra vez: mucha»; cada pregunta tiene sus palabras.
export const levelText = (key: FeelingKey, value: number | null): string | null => {
  const levels = FEELINGS.find((feeling) => feeling.key === key)?.levels
  return levels && (value === 1 || value === 2 || value === 3) ? levels[value].toLowerCase() : null
}
