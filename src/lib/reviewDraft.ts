import type { GirthKey } from '@/lib/girths'
import type { Measurement } from '@/lib/profiles'
import type { Pose } from '@/lib/progressPhotos'
import type { ReviewDevice } from '@/lib/review'

// El asistente de medidas a medias: lo apuntado se queda en el móvil hasta terminar. Solo vale el mismo día.
export type ReviewStep = 'tanita' | 'girths' | 'photos' | 'done'
export type TanitaKey = 'weight' | 'bodyFat' | 'muscle' | 'water' | 'visceral' | 'bone'

export type ReviewWizardDraft = {
  step: ReviewStep
  tanita: Record<TanitaKey, string>
  girths: Record<GirthKey, string>
  extraWeight: string
  needsWeight: boolean
  visit: boolean
  device: ReviewDevice
  savedId: string | null
  // La medida de hoy tal como estaba al empezar; solo cuenta si el asistente ya ha guardado.
  baseline: Measurement | null
  photos: Pose[]
  nextOn: string
}

const key = (userId: string) => `taper:review-draft:${userId}`
const STEPS: readonly ReviewStep[] = ['tanita', 'girths', 'photos', 'done']

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

export function loadReviewDraft(userId: string, day: string): ReviewWizardDraft | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key(userId)) ?? 'null')
    if (!isRecord(raw) || raw.day !== day) return null
    if (!STEPS.includes(raw.step as ReviewStep) || !isRecord(raw.tanita) || !isRecord(raw.girths) || !Array.isArray(raw.photos)) return null
    return raw as unknown as ReviewWizardDraft
  } catch {
    return null
  }
}

export function saveReviewDraft(userId: string, day: string, draft: ReviewWizardDraft): void {
  try {
    localStorage.setItem(key(userId), JSON.stringify({ day, ...draft }))
  } catch {
    // Sin almacenamiento (modo privado, cuota) se pierde al salir, nada más.
  }
}

export function clearReviewDraft(userId: string): void {
  try {
    localStorage.removeItem(key(userId))
  } catch {
    // Igual que arriba.
  }
}
