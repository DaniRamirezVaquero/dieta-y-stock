import type { Catalog } from '@/lib/dietImport'
import type { Dish } from '@/lib/dishes'
import type { Food } from '@/lib/foods'

// Catálogo mínimo y ids deterministas para los tests de la importación de dietas.
export function food(id: string, name: string, units: Array<[string, string, number]> = []): Food {
  return {
    id,
    name,
    category: 'other',
    kcal: 100,
    protein: 5,
    carbs: 10,
    fat: 2,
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
    units: units.map(([unitId, unitName, grams]) => ({ id: unitId, name: unitName, grams })),
  }
}

export function dish(id: string, name: string): Dish {
  return { id, name, batchFriendly: false, fridgeDays: 3, steps: [], ingredients: [] }
}

export const CATALOG: Catalog = {
  foods: [
    food('f-pollo', 'Pechuga de pollo'),
    food('f-pan', 'Pan integral', [['u-mini', 'mini bocadillo', 50]]),
    food('f-tomate', 'Tomate', [['u-ud', 'ud', 150]]),
    food('f-arroz', 'Arroz basmati'),
  ],
  dishes: [dish('d-lentejas', 'Lentejas con verduras')],
}

export function counter(prefix = 'id'): () => string {
  let n = 0
  return () => `${prefix}-${(n += 1)}`
}
