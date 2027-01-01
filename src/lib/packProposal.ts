import { addDays } from '@/lib/dates'
import type { Catalog } from '@/lib/dayPortions'
import { MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import type { MealNeed } from '@/lib/mealNeeds'
import { cutsOn } from '@/lib/thawReminders'

// Un paquete propuesto (fase 54): una comida del plan que necesita el alimento congelado, con los gramos de la casa
// para esa comida y el corte que pide el plato (null si ninguno lo pide). `dishName` (issue 286) es el plato de esa
// comida que lleva el alimento —varios, unidos con « + »—, o el nombre de la opción si va suelto sin plato, o null
// si tampoco hay: solo identifica la fila al guardar, no se guarda en el paquete de stock.
export type ProposedPack = { mealDate: string; meal: MealType; cut: string | null; grams: number; dishName: string | null; wanted: number }

export type PackProposal = {
  packs: ProposedPack[]
  // Gramos comprados que no caben en ningún paquete (comidas que se comen fresco, o más compra que plan).
  leftover: number
}

type ProposalInput = {
  // Comidas del plan de los próximos días (las de `MealNeed.foodGrams` ya son de toda la casa).
  needs: MealNeed[]
  catalog: Catalog
  foodId: string
  // Día de la compra (YYYY-MM-DD): lo de ese día y el siguiente no se congela.
  purchaseDate: string
  // Gramos comprados.
  quantity: number
}

const round2 = (value: number): number => Math.round(value * 100) / 100

// Qué plato nombra el paquete: los de la comida que llevan el alimento; sin plato, el nombre de la opción.
function dishNameOf(need: MealNeed, foodId: string, catalog: Catalog): string | null {
  const names = [
    ...new Set(
      need.dishIds.flatMap((dishId) => {
        const dish = catalog.dishes.get(dishId)
        return dish?.ingredients.some((item) => item.foodId === foodId) ? [dish.name] : []
      }),
    ),
  ]
  if (names.length > 0) return names.join(' + ')
  return need.optionName?.trim() ? need.optionName : null
}

// Paquetes de una comida: uno por corte (con los gramos de ese corte) y, si el plato no pide corte o sobra algo, uno
// más sin corte con el resto de la comida.
function mealPacks(need: MealNeed, foodId: string, catalog: Catalog): ProposedPack[] {
  const total = need.foodGrams[foodId] ?? 0
  if (total <= 0) return []
  const dishName = dishNameOf(need, foodId, catalog)
  const packs: ProposedPack[] = []
  let rest = total
  // Con varios platos en la comida cada corte trae los gramos enteros de la comida: nunca pasan del total.
  for (const cut of cutsOn([need], need.date, foodId, catalog)) {
    const grams = Math.min(cut.grams ?? 0, rest)
    if (cut.meal !== need.meal || grams <= 0) continue
    packs.push({ mealDate: need.date, meal: need.meal, cut: cut.prep, grams, dishName, wanted: grams })
    rest -= grams
  }
  if (rest > 0) packs.push({ mealDate: need.date, meal: need.meal, cut: null, grams: rest, dishName, wanted: rest })
  return packs
}

// Reparte lo comprado en paquetes, uno por comida del plan que necesita el alimento congelado. Omite las comidas
// del día de la compra y del siguiente; recorta el último paquete a lo que quede y no crea más cuando se acaba.
export function proposePacks({ needs, catalog, foodId, purchaseDate, quantity }: ProposalInput): PackProposal {
  const firstFrozenDay = addDays(purchaseDate, 2)
  const meals = needs
    .filter((need) => need.date >= firstFrozenDay && need.foodIds.includes(foodId))
    .sort((a, b) => a.date.localeCompare(b.date) || MEAL_ORDER.indexOf(a.meal) - MEAL_ORDER.indexOf(b.meal))
  const packs: ProposedPack[] = []
  let left = round2(quantity)
  for (const meal of meals) {
    for (const pack of mealPacks(meal, foodId, catalog)) {
      if (left <= 0) break
      const grams = round2(Math.min(pack.grams, left))
      packs.push({ ...pack, grams })
      left = round2(left - grams)
    }
  }
  return { packs, leftover: Math.max(left, 0) }
}
