import { daysBetween } from '@/lib/dates'
import { LIGHT_MEALS } from '@/lib/dietOptions'
import type { DietOption, DietSlot } from '@/lib/diets'

// Si las marcadas de este bloque se turnan: desayuno, media mañana o merienda, no libre y con ≥ 2 marcadas.
export function rotates(slot: Pick<DietSlot, 'meal' | 'isFree' | 'options'>): boolean {
  return LIGHT_MEALS.includes(slot.meal) && !slot.isFree && slot.options.length >= 2
}

// Lo que se come ese día sin elección guardada: en un bloque que rota, la marcada nº (días desde el inicio de la dieta
// mod nº de marcadas), en el orden de `slot.options`; en el resto, la primera. null si es libre o no hay opciones.
export function rotationOption(
  slot: Pick<DietSlot, 'meal' | 'isFree' | 'options'>,
  startsOn: string,
  date: string,
): DietOption | null {
  if (slot.isFree || slot.options.length === 0) return null
  if (!rotates(slot)) return slot.options[0]
  const index = ((daysBetween(startsOn, date) % slot.options.length) + slot.options.length) % slot.options.length
  return slot.options[index]
}
