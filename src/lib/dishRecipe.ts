import { ROLE_LABEL } from '@/lib/catalogLabels'
import type { Dish, DishIngredient } from '@/lib/dishes'
import { formatNumber, gramsOf } from '@/lib/nutrition'
import { shownQuantity, type ShownQuantity } from '@/lib/text'

// Ficha suelta de un plato guardado (mejora 130): la receta base tal como está guardada, por persona y
// sin escalar a ningún objetivo. El escalado solo ocurre al añadir el plato a una comida del día.
export type DishRecipeLine = {
  key: string
  name: string
  // Corte o preparación guardado («en filetes»); null si no hay.
  prep: string | null
  // Cantidad base escrita para cocinar («100 g», «1½ puñados» con los gramos ocultos, «60–90 g»);
  // nunca una cantidad inventada.
  quantity: ShownQuantity
  // Qué es esa cantidad («Periférico · por tanda», «Proteína principal · rango por ración»).
  detail: string
}

const gramsText = (grams: number): string => `${formatNumber(grams)} g`
const plain = (text: string): ShownQuantity => ({ text, gramsText: null })

// «100 g» o «1½ puñados» con los 45 g ocultos tras tocar la unidad (mejora 129).
function amountText(ingredient: DishIngredient): ShownQuantity | null {
  if (ingredient.amount === null) return null
  if (ingredient.unitName === null) return plain(gramsText(ingredient.amount))
  const grams = ingredient.unitGrams === null ? null : gramsOf(ingredient.amount, ingredient.unitGrams)
  return shownQuantity(ingredient.amount, ingredient.unitName, grams)
}

// La principal no guarda cantidad fija: la dimensiona el motor. En la ficha va su rango por ración si lo
// tiene y, en un plato de proporción fija, los gramos de referencia de la receta. Sin ninguna de las dos
// cosas no se inventa una cifra: se dice que se ajusta al objetivo dentro del flujo del día.
function mainLine(dish: Dish, ingredient: DishIngredient, shared: boolean): DishRecipeLine {
  const role = ROLE_LABEL[ingredient.role]
  const share = shared ? ` · ${formatNumber(ingredient.share)} %` : ''
  const base = { key: ingredient.id, name: ingredient.foodName, prep: ingredient.prep }
  if (dish.proportion) {
    return { ...base, quantity: plain(gramsText(dish.proportion.referenceG)), detail: `${role}${share} · gramos de referencia de la receta` }
  }
  const { minAmount: min, maxAmount: max } = ingredient
  if (min !== null && max !== null) {
    return { ...base, quantity: plain(`${formatNumber(min)}–${formatNumber(max)} g`), detail: `${role}${share} · rango por ración` }
  }
  if (min !== null) return { ...base, quantity: plain(`desde ${gramsText(min)}`), detail: `${role}${share} · rango por ración` }
  if (max !== null) return { ...base, quantity: plain(`hasta ${gramsText(max)}`), detail: `${role}${share} · rango por ración` }
  return { ...base, quantity: plain('—'), detail: `${role}${share} · sin cantidad fija: se ajusta al objetivo al añadirlo a una comida` }
}

function fixedLine(ingredient: DishIngredient): DishRecipeLine {
  const quantity = amountText(ingredient)
  const basis = ingredient.role === 'peripheral' ? (ingredient.basis === 'batch' ? ' · por tanda' : ' · por persona') : ''
  return {
    key: ingredient.id,
    name: ingredient.foodName,
    prep: ingredient.prep,
    // Un básico sin cantidad es «a gusto», como en la ficha de cocinar; un periférico sin cantidad no
    // debería existir (el editor la exige) y tampoco se le inventa una.
    quantity: quantity ?? plain(ingredient.role === 'staple' ? 'a gusto' : '—'),
    detail: `${ROLE_LABEL[ingredient.role]}${basis}`,
  }
}

export function dishRecipeLines(dish: Dish): DishRecipeLine[] {
  return dish.ingredients.map((ingredient) =>
    ingredient.role === 'main_protein' || ingredient.role === 'main_carb'
      ? mainLine(dish, ingredient, dish.ingredients.filter((item) => item.role === ingredient.role).length > 1)
      : fixedLine(ingredient),
  )
}

// Ración total de un plato de proporción fija, si está guardada («350–450 g por persona»).
export function dishTotalServingText(dish: Dish): string | null {
  const proportion = dish.proportion
  if (!proportion || (proportion.minTotalG === null && proportion.maxTotalG === null)) return null
  if (proportion.minTotalG !== null && proportion.maxTotalG !== null) {
    return `${formatNumber(proportion.minTotalG)}–${formatNumber(proportion.maxTotalG)} g por persona`
  }
  return proportion.minTotalG !== null
    ? `desde ${gramsText(proportion.minTotalG)} por persona`
    : `hasta ${gramsText(proportion.maxTotalG as number)} por persona`
}
