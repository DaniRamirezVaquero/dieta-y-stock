import type { AddedItem } from '@/lib/mealDetail'
import type { MealLog } from '@/lib/mealLogs'
import type { OtherItem } from '@/lib/mealOther'
import { restKey } from '@/lib/mealRest'

// Claves de lo quitado: una principal es «main:persona:ingrediente»; una línea de «Sale del stock», «line:clave».
export const mainKey = (userId: string, ingredientId: string) => `main:${userId}:${ingredientId}`
export const lineKey = (key: string) => `line:${key}`

// Con qué empieza el formulario al editar una confirmación: lo que la persona escribió (`detail`), pasado a la forma
// que usan los hooks del formulario. Sin `detail` (confirmaciones anteriores o apuntadas por el servidor) no hay nada
// guardado y se parte del plan.
export type EditStart = {
  // Gramos de las principales, por «persona:ingrediente».
  mains: Record<string, number>
  // Gramos de cada línea de «Sale del stock» corregida, por clave de línea (el formulario los pasa a la unidad del campo).
  lines: Record<string, number>
  // Lo que estaba quitado (cantidad 0).
  removed: string[]
  added: AddedItem[]
  other: Record<string, OtherItem[]>
  // Los alimentos que se marcaron «Se acabó».
  finished: string[]
  // Los gramos «a ojo» que se cambiaron, por «alimento:persona» (`byEyeKey`).
  byEye: Record<string, number>
}

const NOTHING: EditStart = { mains: {}, lines: {}, removed: [], added: [], other: {}, finished: [], byEye: {} }

// Clave de lo «a ojo» de una persona: «alimento:persona».
export const byEyeKey = (foodId: string, userId: string) => `${foodId}:${userId}`

// Clave de la fila «a ojo» de una persona entre las filas quitadas o cambiadas: «eye:alimento:persona».
export const EYE_ROW_PREFIX = 'eye:'
export const eyeRowKey = (foodId: string, userId: string) => `${EYE_ROW_PREFIX}${byEyeKey(foodId, userId)}`

// El batido de la comida que se edita: `taken` dice si el formulario empieza contándolo o con él quitado.
export type ShakeStart = { key: string; grams: number; taken: boolean }

export function editStart(log: MealLog | undefined, shake?: ShakeStart): EditStart {
  const start = savedStart(log)
  if (!shake) return start
  const key = lineKey(shake.key)
  const removed = start.removed.filter((item) => item !== key)
  return {
    ...start,
    lines: { ...start.lines, [shake.key]: shake.taken ? shake.grams : 0 },
    removed: shake.taken ? removed : [...removed, key],
  }
}

function savedStart(log: MealLog | undefined): EditStart {
  const detail = log?.detail
  if (!log || !detail) return NOTHING
  const zeroed = (grams: Record<string, number>) => Object.entries(grams).filter(([, value]) => value === 0).map(([key]) => key)
  return {
    mains: Object.fromEntries(Object.entries(detail.mains).map(([id, grams]) => [`${log.userId}:${id}`, grams])),
    lines: detail.lines,
    removed: [
      ...zeroed(detail.mains).map((id) => mainKey(log.userId, id)),
      ...zeroed(detail.lines).map(lineKey),
      ...detail.byEye.filter((change) => change.grams === 0).map((change) => eyeRowKey(change.foodId, log.userId)),
      ...(detail.restRemoved ? [restKey(log.userId)] : []),
    ],
    added: detail.added,
    other: detail.other.length > 0 ? { [log.userId]: detail.other } : {},
    finished: detail.finished,
    byEye: Object.fromEntries(detail.byEye.map((change) => [byEyeKey(change.foodId, change.userId), change.grams])),
  }
}
