import type { Level, ReviewAnswers } from './progressFeelings'
import { NOTE_MAX } from './progressFeelings'

// «Cómo ha ido» a medias: el paso y las respuestas se guardan en el móvil hasta terminar. Solo valen el mismo día.
export type BalanceDraft = { step: number; answers: ReviewAnswers | null }

const key = (userId: string) => `taper:balance-draft:${userId}`
const EMPTY: BalanceDraft = { step: 0, answers: null }

const level = (raw: unknown): Level | null => (raw === 1 || raw === 2 || raw === 3 ? raw : null)

function answersOf(raw: unknown): ReviewAnswers | null {
  if (typeof raw !== 'object' || raw === null) return null
  const value = raw as Record<string, unknown>
  return {
    hunger: level(value.hunger),
    energy: level(value.energy),
    digestion: level(value.digestion),
    note: typeof value.note === 'string' ? value.note.slice(0, NOTE_MAX) : null,
  }
}

export function loadBalanceDraft(userId: string, day: string): BalanceDraft {
  try {
    const raw = JSON.parse(localStorage.getItem(key(userId)) ?? 'null') as { day?: unknown; step?: unknown; answers?: unknown } | null
    if (raw?.day !== day) return EMPTY
    const step = typeof raw.step === 'number' && Number.isInteger(raw.step) && raw.step > 0 ? raw.step : 0
    return { step, answers: answersOf(raw.answers) }
  } catch {
    return EMPTY
  }
}

export function saveBalanceDraft(userId: string, day: string, change: Partial<BalanceDraft>): void {
  try {
    localStorage.setItem(key(userId), JSON.stringify({ day, ...loadBalanceDraft(userId, day), ...change }))
  } catch {
    // Sin almacenamiento (modo privado, cuota) se pierde al salir, nada más.
  }
}

export function clearBalanceDraft(userId: string): void {
  try {
    localStorage.removeItem(key(userId))
  } catch {
    // Igual que arriba.
  }
}
