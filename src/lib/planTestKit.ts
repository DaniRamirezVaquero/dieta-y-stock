import type { MealType, RotationWeek, Weekday } from '@/lib/dietLabels'
import { NO_DRINK } from '@/lib/dietOptions'
import type { Diet, DietOption, DietSlot } from '@/lib/diets'
import type { BatchDish } from '@/lib/planBatches'

// Dietas mínimas para los tests del plan. Ids legibles: «o-curry», «s-lunch-1-1»…
export function option(id: string, name: string, dishIds: string[] = []): DietOption {
  return {
    id,
    name,
    description: null,
    selected: true,
    own: false,
    itemGroups: [],
    items: dishIds.map((dishId, index) => ({
      id: `${id}-i${index}`,
      dishId,
      foodId: null,
      name: dishId,
      amount: null,
      unitName: null,
      unitGrams: null,
    })),
  }
}

export function slot(
  id: string,
  meal: MealType,
  week: RotationWeek | null,
  weekday: Weekday | null,
  options: DietOption[],
  isFree = false,
): DietSlot {
  return { id, meal, week, weekday, isFree, options, allOptions: options }
}

export function diet(
  id: string,
  startsOn: string,
  slots: DietSlot[],
  extra: Partial<Pick<Diet, 'firstMeal' | 'rotationWeeks' | 'name' | 'weekShifts'>> = {},
): Diet {
  return { id, name: extra.name ?? `Dieta ${id}`, startsOn, firstMeal: extra.firstMeal ?? 'breakfast', rotationWeeks: extra.rotationWeeks ?? 1, weekShifts: extra.weekShifts ?? [], slots, breakfastDrink: NO_DRINK }
}

export const CURRY: BatchDish = { id: 'd-curry', name: 'Pollo al curry', batchFriendly: true, fridgeDays: 3 }
export const ENSALADA: BatchDish = { id: 'd-ensalada', name: 'Ensalada', batchFriendly: false, fridgeDays: 1 }
export const DISHES = new Map([CURRY, ENSALADA].map((dish) => [dish.id, dish]))

// Dieta de una semana que empieza el lunes 2-nov-2026: desayuno diario con 2 opciones; almuerzo todos los
// días con curry (o ensalada); cena libre el sábado y curry/ensalada el resto.
export function weekDiet(startsOn = '2026-11-02'): Diet {
  return diet('dA', startsOn, [
    slot('s-bk', 'breakfast', null, null, [option('o-tostada', 'Tostada'), option('o-yogur', 'Yogur')]),
    slot('s-lunch', 'lunch', null, null, [option('o-curry', 'Curry', [CURRY.id]), option('o-ensalada', 'Ensalada', [ENSALADA.id])]),
    slot('s-dinner', 'dinner', null, null, [option('o-curry-d', 'Curry', [CURRY.id]), option('o-ens-d', 'Ensalada', [ENSALADA.id])]),
    slot('s-dinner-sat', 'dinner', 1, 6, [], true),
  ])
}
