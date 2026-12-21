import { ROLE_LABEL } from '@/lib/catalogLabels'
import type { Dish, DishIngredient } from '@/lib/dishes'
import { formatNumber, gramsOf } from '@/lib/nutrition'
import { pluralizeUnit } from '@/lib/text'

// Ficha suelta de un plato guardado (mejora 130): la receta base tal como está guardada, por persona y
// sin escalar a ningún objetivo. El escalado solo ocurre al añadir el plato a una comida del día.
export type DishRecipeLine = {
  key: string
  name: string
  // Corte o preparación guardado («en filetes»); null si no hay.
  prep: string | null
  // Cantidad base escrita para cocinar («100 g», «1 ud (80 g)», «60–90 g»); nunca una cantidad inventada.
  quantity: string
  // Qué es esa cantidad («Periférico · por tanda», «Proteína principal · rango por ración»).
  detail: string
}

const gramsText = (grams: number): string => `${formatNumber(grams)} g`

// «100 g», «1 ud (80 g)»: la unidad casera lleva sus gramos al lado, como en el resto de la app.
function amountText(ingredient: DishIngredient): string | null {
  if (ingredient.amount === null) return null
  if (ingredient.unitName === null) return gramsText(ingredient.amount)
  const unit = pluralizeUnit(ingredient.amount, ingredient.unitName)
  return ingredient.unitGrams === null ? unit : `${unit} (${gramsText(gramsOf(ingredient.amount, ingredient.unitGrams))})`
}

// La principal no guarda cantidad fija: la dimensiona el motor. En la ficha va su rango por ración si lo
// tiene y, en un plato de proporción fija, los gramos de referencia de la receta. Sin ninguna de las dos
// cosas no se inventa una cifra: se dice que se ajusta al objetivo dentro del flujo del día.
function mainLine(dish: Dish, ingredient: DishIngredient, shared: boolean): DishRecipeLine {
  const role = ROLE_LABEL[ingredient.role]
  const share = shared ? ` · ${formatNumber(ingredient.share)} %` : ''
  const base = { key: ingredient.id, name: ingredient.foodName, prep: ingredient.prep }
  if (dish.proportion) {
    return { ...base, quantity: gramsText(dish.proportion.referenceG), detail: `${role}${share} · gramos de referencia de la receta` }
  }
  const { minAmount: min, maxAmount: max } = ingredient
  if (min !== null && max !== null) {
    return { ...base, quantity: `${formatNumber(min)}–${formatNumber(max)} g`, detail: `${role}${share} · rango por ración` }
  }
  if (min !== null) return { ...base, quantity: `desde ${gramsText(min)}`, detail: `${role}${share} · rango por ración` }
  if (max !== null) return { ...base, quantity: `hasta ${gramsText(max)}`, detail: `${role}${share} · rango por ración` }
  return { ...base, quantity: '—', detail: `${role}${share} · sin cantidad fija: se ajusta al objetivo al añadirlo a una comida` }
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
    quantity: quantity ?? (ingredient.role === 'staple' ? 'a gusto' : '—'),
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
