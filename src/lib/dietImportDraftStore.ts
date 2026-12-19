import type { ImportDraft } from '@/lib/dietImport'

// El borrador de la revisión (mejora 63 B) se guarda en el móvil con la fecha y el texto del que salió, para retomarlo
// al volver. Se descarta al guardar la dieta, al rehacer la revisión o pasadas dos semanas (la vigencia ya no valdría).
const KEY = 'diet-import-draft'
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000

// `edited`: la persona ha cambiado algo respecto a lo que salió del texto (al retomar, «Volver a pegar» avisa de que se pierde).
export type StoredDraft = { savedAt: string; text: string; draft: ImportDraft; edited: boolean }

const isArray = (value: unknown): boolean => Array.isArray(value)

// Lo guardado puede venir de una versión anterior o estar a medias: solo se acepta lo que tiene la forma del borrador.
function isDraft(value: unknown): value is ImportDraft {
  if (typeof value !== 'object' || value === null) return false
  const draft = value as Record<string, unknown>
  return (
    typeof draft.name === 'string' &&
    typeof draft.startsOn === 'string' &&
    isArray(draft.slots) &&
    isArray(draft.newFoods) &&
    isArray(draft.newDishes) &&
    isArray(draft.newUnits) &&
    isArray(draft.reusedDishIds)
  )
}

export function readStoredDraft(now = Date.now()): StoredDraft | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw === null) return null
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const stored = parsed as Record<string, unknown>
    if (typeof stored.savedAt !== 'string' || typeof stored.text !== 'string' || !isDraft(stored.draft)) return null
    const age = now - new Date(stored.savedAt).getTime()
    if (Number.isNaN(age) || age > MAX_AGE_MS) return null
    return { savedAt: stored.savedAt, text: stored.text, draft: stored.draft, edited: stored.edited === true }
  } catch {
    return null
  }
}

export function storeDraft(text: string, draft: ImportDraft, edited: boolean, now = new Date()) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ savedAt: now.toISOString(), text, draft, edited }))
  } catch {
    // Sin almacenamiento o sin sitio: la revisión sigue, solo que no se podrá retomar.
  }
}

export function clearStoredDraft() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nada que borrar.
  }
}
