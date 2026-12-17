import type { MealType } from '@/lib/dietLabels'
import { EMPTY_DRAFT, isEmptyDraft, type EstimateDraft } from '@/lib/mealEstimateDraft'

// Ir a la app de Gemini puede hacer que Android cierre esta app: el borrador se guarda aquí hasta confirmar.
const PREFIX = 'estimate:'
const MAX_AGE_MS = 2 * 24 * 60 * 60 * 1000

type Stored = { draft: EstimateDraft; savedAt: number }

export const draftKey = (userId: string, date: string, meal: MealType): string => `${PREFIX}${userId}:${date}:${meal}`

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function read(raw: string | null): Stored | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<Stored>
    if (typeof value.savedAt !== 'number' || value.draft === null || typeof value.draft !== 'object') return null
    return { draft: { ...EMPTY_DRAFT, ...value.draft }, savedAt: value.savedAt }
  } catch {
    return null
  }
}

// El borrador guardado; lo de hace más de 2 días (o roto) se ignora y se limpia.
export function loadDraft(key: string, now = Date.now()): EstimateDraft | null {
  const store = storage()
  if (!store) return null
  const stored = read(store.getItem(key))
  if (!stored || now - stored.savedAt > MAX_AGE_MS) {
    store.removeItem(key)
    return null
  }
  return stored.draft
}

export function saveDraft(key: string, draft: EstimateDraft, now = Date.now()): void {
  const store = storage()
  if (!store) return
  try {
    if (isEmptyDraft(draft)) store.removeItem(key)
    else store.setItem(key, JSON.stringify({ draft, savedAt: now } satisfies Stored))
  } catch {
    // Sin espacio o sin permiso: se pierde el borrador, no la comida.
  }
}

export function clearDraft(key: string): void {
  storage()?.removeItem(key)
}

// Limpia lo caducado de otras comidas que nadie volvió a abrir.
export function sweepDrafts(now = Date.now()): void {
  const store = storage()
  if (!store) return
  for (const key of Object.keys(store).filter((name) => name.startsWith(PREFIX))) {
    const stored = read(store.getItem(key))
    if (!stored || now - stored.savedAt > MAX_AGE_MS) store.removeItem(key)
  }
}
