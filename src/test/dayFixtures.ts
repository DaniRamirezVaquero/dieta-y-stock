import type { MealType } from '@/lib/dietLabels'
import { NO_DRINK } from '@/lib/dietOptions'
import type { Diet, DietItem, DietOption, DietSlot, DietSummary } from '@/lib/diets'
import type { Dish, DishIngredient } from '@/lib/dishes'
import type { Food } from '@/lib/foods'
import type { Profile } from '@/lib/profiles'
import type { DailyTarget } from '@/lib/targets'

// Alimentos tipo BEDCA (valores por 100 g en crudo) para los tests del motor de cantidades.
export function makeFood(
  id: string,
  name: string,
  kcal: number,
  protein: number,
  carbs: number,
  fat: number,
  extra: Partial<Food> = {},
): Food {
  return {
    id,
    name,
    category: protein >= carbs ? 'protein' : 'carb',
    kcal,
    protein,
    carbs,
    fat,
    store: 'mercadona',
    location: 'pantry',
    isStaple: false,
    keeping: 'freezes',
    stockMode: 'weighed',
    openDays: null,
    thawNeeded: true,
    openedLocation: null,
    household: false,
    maxServingG: null,
    mainKind: null,
    portionStepG: null,
    portionUnitId: null,
    purchaseStepG: null,
    purchaseUnitId: null,
    mercadonaProduct: null,
    units: [],
    ...extra,
  }
}

export const FOODS = {
  pollo: makeFood('f-pollo', 'Pechuga de pollo', 110, 23, 0, 1.5),
  lentejas: makeFood('f-lentejas', 'Lentejas', 340, 24, 49, 1.8, { category: 'carb' }),
  arroz: makeFood('f-arroz', 'Arroz', 350, 7, 78, 0.6, { category: 'carb' }),
  patata: makeFood('f-patata', 'Patata', 77, 2, 17, 0.1, { category: 'carb' }),
  salmon: makeFood('f-salmon', 'Salmón', 200, 20, 0, 13),
  huevo: makeFood('f-huevo', 'Huevo', 140, 12.5, 0.7, 10, {
    units: [{ id: 'u-huevo', name: 'ud', grams: 60 }],
    portionUnitId: 'u-huevo',
  }),
  gambas: makeFood('f-gambas', 'Gambas', 90, 20, 0, 1),
  yogur: makeFood('f-yogur', 'Yogur natural', 60, 4, 5, 3, { category: 'other' }),
  pan: makeFood('f-pan', 'Pan integral', 240, 9.5, 44, 2, {
    category: 'carb',
    units: [{ id: 'u-tostada', name: 'tostada', grams: 30 }],
  }),
  pavo: makeFood('f-pavo', 'Pavo', 105, 21, 1, 2),
  zanahoria: makeFood('f-zanahoria', 'Zanahoria', 40, 1, 9, 0.2, {
    category: 'other',
    units: [{ id: 'u-zanahoria', name: 'ud', grams: 80 }],
  }),
  aove: makeFood('f-aove', 'AOVE', 900, 0, 0, 100, { category: 'other', isStaple: true }),
  whey: makeFood('f-whey', 'Proteína whey', 400, 80, 8, 6, {
    units: [{ id: 'u-cacito', name: 'cacito', grams: 30 }],
    portionUnitId: 'u-cacito',
  }),
} satisfies Record<string, Food>

export const FOOD_MAP = new Map<string, Food>(Object.values(FOODS).map((food) => [food.id, food]))

export function ingredient(food: Food, extra: Partial<DishIngredient> = {}): DishIngredient {
  return {
    id: `i-${food.id}`,
    foodId: food.id,
    foodName: food.name,
    role: 'peripheral',
    amount: null,
    unitId: null,
    unitName: null,
    unitGrams: null,
    basis: null,
    countsKcal: false,
    share: 100,
    minAmount: null,
    maxAmount: null,
    prep: null,
    ...extra,
  }
}

export const main = (food: Food, role: 'main_protein' | 'main_carb', extra: Partial<DishIngredient> = {}) =>
  ingredient(food, { role, ...extra })

export function makeDish(id: string, name: string, ingredients: DishIngredient[], steps: string[] = []): Dish {
  return { id, name, batchFriendly: false, fridgeDays: 3, steps, ingredients }
}

export const ZANAHORIA_SERVING = ingredient(FOODS.zanahoria, {
  role: 'peripheral',
  amount: 1,
  unitId: 'u-zanahoria',
  unitName: 'ud',
  unitGrams: 80,
  basis: 'serving',
  countsKcal: true,
})

export const LENTEJAS_CON_POLLO = makeDish(
  'd-lentejas',
  'Lentejas con pollo',
  [
    main(FOODS.pollo, 'main_protein'),
    main(FOODS.lentejas, 'main_carb'),
    ZANAHORIA_SERVING,
    ingredient(FOODS.aove, { role: 'staple', amount: 10 }),
  ],
  ['Sofríe la cebolla.', 'Añade las lentejas y el pollo.'],
)
export const SALMON_CON_PATATA = makeDish('d-salmon', 'Salmón con patata', [
  main(FOODS.salmon, 'main_protein'),
  main(FOODS.patata, 'main_carb'),
])

export const DISHES = new Map<string, Dish>([LENTEJAS_CON_POLLO, SALMON_CON_PATATA].map((dish) => [dish.id, dish]))

export const dishItem = (dish: Dish): DietItem => ({
  id: `it-${dish.id}`,
  dishId: dish.id,
  foodId: null,
  name: dish.name,
  amount: null,
  unitName: null,
  unitGrams: null,
})
export const foodItem = (
  food: Food,
  amount: number | null,
  unit: { name: string; grams: number } | null = null,
): DietItem => ({
  id: `it-${food.id}`,
  dishId: null,
  foodId: food.id,
  name: food.name,
  amount,
  unitName: unit?.name ?? null,
  unitGrams: unit?.grams ?? null,
})

export function option(name: string, items: DietItem[]): DietOption {
  return { id: `o-${name}`, name, description: null, selected: true, own: false, itemGroups: [], items }
}
export function slot(meal: MealType, options: DietOption[], extra: Partial<DietSlot> = {}): DietSlot {
  return {
    id: `s-${meal}-${extra.week ?? 0}-${extra.weekday ?? 0}`,
    meal,
    week: null,
    weekday: null,
    isFree: false,
    options,
    allOptions: options,
    ...extra,
  }
}
export function summary(id: string, startsOn: string, extra: Partial<DietSummary> = {}): DietSummary {
  return { id, name: `Dieta ${id}`, startsOn, firstMeal: 'breakfast', rotationWeeks: 1, weekShifts: [], ...extra }
}
export function makeDiet(id: string, startsOn: string, slots: DietSlot[], extra: Partial<DietSummary> = {}): Diet {
  return { ...summary(id, startsOn, extra), slots, breakfastDrink: NO_DRINK }
}

// Menú tipo: desayuno fijo, almuerzo de lentejas con pollo, merienda de yogur y cena de salmón con patata.
export function standardDiet(): Diet {
  return makeDiet('d1', '2026-10-26', [
    slot('breakfast', [
      option('Tostadas', [foodItem(FOODS.pan, 2, { name: 'tostada', grams: 30 }), foodItem(FOODS.pavo, 40)]),
    ]),
    slot('lunch', [option(LENTEJAS_CON_POLLO.name, [dishItem(LENTEJAS_CON_POLLO)])]),
    slot('snack', [option('Yogur', [foodItem(FOODS.yogur, 125)])]),
    slot('dinner', [option(SALMON_CON_PATATA.name, [dishItem(SALMON_CON_PATATA)])]),
  ])
}

export function makeTarget(kcal: number, proteinG: number, fatG: number, carbsG: number): DailyTarget {
  return {
    kcal,
    proteinG,
    proteinMinG: Math.round(proteinG * 0.8),
    fatG,
    carbsG,
    method: 'katch_mcardle',
    leanMassKg: 60,
    bmrKcal: 1800,
    tdeeKcal: 2400,
    carbsClamped: false,
    activity: { source: 'level' },
  }
}

export function makeProfile(userId: string, extra: Partial<Profile> = {}): Profile {
  return {
    userId,
    sex: 'male',
    birthDate: '1990-05-10',
    heightCm: 178,
    activityLevel: 'light',
    useHealthActivity: false,
    goal: 'maintain',
    goalAdjustmentPct: 0,
    proteinGPerKg: 2,
    proteinMinGPerKg: 1.6,
    fatGPerKg: 0.8,
    lunchSharePct: 55,
    shakeEnabled: false,
    shakeMeal: 'snack',
    shakeFoodId: null,
    shakeReplacesMeal: false,
    ...extra,
  }
}
