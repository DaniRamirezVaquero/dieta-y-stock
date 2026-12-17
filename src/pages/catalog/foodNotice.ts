// Qué ha pasado en la ficha de alimento, para confirmarlo al volver a la lista.
export type FoodNotice = { kind: 'created' | 'edited' | 'deleted'; id: string; name: string }

export function foodNoticeFromState(state: unknown): FoodNotice | null {
  if (typeof state !== 'object' || state === null || !('foodNotice' in state)) return null
  const { foodNotice } = state as { foodNotice: Partial<FoodNotice> | null }
  if (!foodNotice || typeof foodNotice.id !== 'string' || typeof foodNotice.name !== 'string') return null
  if (foodNotice.kind !== 'created' && foodNotice.kind !== 'edited' && foodNotice.kind !== 'deleted') return null
  return { kind: foodNotice.kind, id: foodNotice.id, name: foodNotice.name }
}

export function foodNoticeText({ kind, name }: FoodNotice): string {
  if (kind === 'created') return `Alimento «${name}» guardado.`
  if (kind === 'edited') return `Cambios en «${name}» guardados.`
  return `Alimento «${name}» borrado.`
}
