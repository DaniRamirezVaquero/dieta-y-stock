// El menú de un borrador de importación como semana → día → comida → opciones, para enseñarlo de solo lectura.
import { allFoods, type Catalog, type ImportDraft, type ItemDraft } from '@/lib/dietImport'
import { MEAL_ORDER, type MealType, type RotationWeek, type Weekday } from '@/lib/dietLabels'
import { formatNumber } from '@/lib/nutrition'

export type PreviewOption = { key: string; name: string; detail: string }
export type PreviewMeal = { meal: MealType; daily: boolean; free: boolean; options: PreviewOption[] }
export type PreviewDay = { weekday: Weekday; meals: PreviewMeal[] }
export type PreviewWeek = { week: RotationWeek; days: PreviewDay[] }
export type MenuPreview = { weeks: PreviewWeek[]; mealsPerDay: number; optionCount: number }

const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7]

export function menuPreview(draft: ImportDraft, catalog: Catalog): MenuPreview {
  const foods = new Map(allFoods(draft, catalog).map((food) => [food.id, food.name]))
  const dishes = new Map([
    ...catalog.dishes.map((dish) => [dish.id, dish.name] as const),
    ...draft.newDishes.map((dish) => [dish.draft.id, dish.draft.name] as const),
  ])
  const nameOf = ({ target }: ItemDraft): string => {
    if (target.kind === 'food') return foods.get(target.id) ?? ''
    if (target.kind === 'dish') return dishes.get(target.id) ?? ''
    return target.name
  }
  const describe = (item: ItemDraft): string =>
    item.amount === null ? nameOf(item) : `${nameOf(item)} ${formatNumber(item.amount)} ${item.unitName ?? 'g'}`
  // Los elementos de un mismo «o» van juntos: «arroz 80 g o quinoa 80 g».
  const detailOf = (items: ItemDraft[]): string => {
    const parts: Array<{ group: number | null; text: string }> = []
    for (const item of items) {
      const same = item.altGroup === null ? undefined : parts.find((part) => part.group === item.altGroup)
      if (same) same.text += ` o ${describe(item)}`
      else parts.push({ group: item.altGroup, text: describe(item) })
    }
    return parts.map((part) => part.text).join(' · ')
  }

  const weeks: PreviewWeek[] = []
  for (let week = 1; week <= draft.rotationWeeks; week += 1) {
    const days: PreviewDay[] = []
    for (const weekday of WEEKDAYS) {
      const meals: PreviewMeal[] = []
      for (const meal of MEAL_ORDER) {
        const slots = draft.slots.filter(
          (slot) => slot.meal === meal && (slot.week === null || (slot.week === week && slot.weekday === weekday)),
        )
        if (slots.length === 0) continue
        meals.push({
          meal,
          daily: slots.every((slot) => slot.week === null),
          free: slots.every((slot) => slot.isFree),
          options: slots
            .filter((slot) => !slot.isFree)
            .flatMap((slot) => slot.options)
            .map((option) => {
              const detail = detailOf(option.items)
              return { key: option.key, name: option.name, detail: detail === option.name ? '' : detail }
            }),
        })
      }
      if (meals.length > 0) days.push({ weekday, meals })
    }
    weeks.push({ week: week as RotationWeek, days })
  }
  return {
    weeks,
    mealsPerDay: new Set(draft.slots.map((slot) => slot.meal)).size,
    optionCount: draft.slots.reduce((total, slot) => total + slot.options.length, 0),
  }
}
