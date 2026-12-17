// Los «o» de una dieta que se está revisando, como frases: «Pan integral 1 tostada o Pan de centeno 1 tostada»,
// con la comida y la opción en la que van para poder cotejarlas con el documento.
import { allFoods, type Catalog, type ImportDraft, type ItemDraft } from '@/lib/dietImport'
import { MEAL_LABEL } from '@/lib/dietLabels'
import { formatNumber } from '@/lib/nutrition'

export type AlternativeLine = { context: string; text: string }

// Una por «o», sin repetir las iguales (el mismo desayuno suele salir varios días).
export function alternativeLines(draft: ImportDraft, catalog: Catalog): AlternativeLine[] {
  const options = draft.slots.flatMap((slot) => slot.options)
  if (!options.some((option) => option.items.some((item) => item.altGroup !== null))) return []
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

  const lines = draft.slots.flatMap((slot) =>
    slot.options.flatMap((option) => {
      const groups = new Set(option.items.flatMap((item) => (item.altGroup === null ? [] : [item.altGroup])))
      return [...groups].map((group) => ({
        context: `${MEAL_LABEL[slot.meal]} · ${option.name}`,
        text: option.items.filter((item) => item.altGroup === group).map(describe).join(' o '),
      }))
    }),
  )
  return [...new Map(lines.map((line) => [`${line.context}|${line.text}`, line])).values()]
}
