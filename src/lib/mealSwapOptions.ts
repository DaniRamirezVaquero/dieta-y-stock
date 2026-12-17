import type { FoodCategory } from '@/lib/catalogLabels'
import type { DayView } from '@/lib/dayView'
import { otherOptions } from '@/lib/mealOther'
import type { SearchOption } from '@/lib/optionSearch'

export const SAME_KIND_GROUP = 'Del mismo tipo'

// Los alimentos que se pueden poner en lugar de otro (o añadir) al confirmar: los de casa, con los del mismo tipo
// arriba. Los platos y las sobras de «Otra cosa» no: aquí se cambia un alimento por otro.
// `except` es el alimento que se sustituye: no se ofrece cambiarlo por sí mismo.
export function swapOptions(day: DayView, kind?: FoodCategory, except?: string): SearchOption<string>[] {
  const foods = otherOptions(day).filter((option) => option.value.startsWith('food:') && option.value !== `food:${except}`)
  if (!kind) return foods
  const same = (option: SearchOption<string>) => day.catalog.foods.get(option.value.slice('food:'.length))?.category === kind
  return [
    ...foods.filter(same).map((option) => ({ ...option, group: SAME_KIND_GROUP })),
    ...foods.filter((option) => !same(option)),
  ]
}
