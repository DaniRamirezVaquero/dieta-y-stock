import { formatDay, isValidISODate } from '@/lib/dates'
import { findUnit, unitsOfFood, type Catalog, type ImportDraft, type ItemDraft } from '@/lib/dietImport'
import { findProblems, foodsNeedingData, invalidNewUnits, isDishInUse, usedCatalogUnits, usedNewFoods } from '@/lib/dietProblems'
import { validateDishDraft } from '@/lib/dishes'
import { UNIT_GRAMS_MAX, validateFoodDraft } from '@/lib/foods'
import { failure, type Result } from '@/lib/result'
import { foodKey } from '@/lib/foodNames'
import { normalizeSearch } from '@/lib/text'
import type { Json } from '@/types/database'

// Campos de la revisión a los que puede apuntar un error.
export type ImportField = 'name' | 'startsOn' | 'problems' | 'newDishes' | 'newFoods' | 'newUnits' | 'slots'
export type ImportPayload = Json // { foods, units, dishes, diet }

const DIET_NAME_MAX = 80

function itemPayload(draft: ImportDraft, catalog: Catalog, item: ItemDraft): Json {
  const base = { alt_group: item.altGroup, selected: item.selected, dish_id: null, food_id: null, amount: null, unit_id: null }
  if (item.target.kind === 'dish') return { ...base, dish_id: item.target.id }
  if (item.target.kind !== 'food') return base
  const unit = findUnit(unitsOfFood(draft, catalog, item.target.id), item.unitName)
  return {
    ...base,
    food_id: item.target.id,
    amount: item.amount,
    unit_id: item.amount !== null && unit?.kind === 'unit' ? unit.id : null,
  }
}

// Sin propuesta no se mandan: import_diet deja la dieta sin café ni leche. Sin desayunos no hay nada que elegir.
function drinkPayload({ breakfastDrink: drink, slots }: ImportDraft): Record<string, Json> {
  if (!drink) return {}
  const hasBreakfast = slots.some((slot) => slot.meal === 'breakfast' && !slot.isFree)
  return {
    breakfast_coffee_food_id: drink.coffeeFoodId,
    breakfast_milk_food_id: drink.milkFoodId,
    breakfast_milk_g: drink.milkGrams,
    breakfast_drink_chosen: drink.chosen && hasBreakfast,
  }
}

// Primer nombre nuevo que ya existe (sin acentos ni mayúsculas) entre los existentes o entre los nuevos.
// Los existentes no se comparan entre sí: un catálogo con «Atún» y «Atun» no bloquea la importación.
function clashingName(existing: string[], added: string[], key: (name: string) => string = normalizeSearch): string | null {
  const seen = new Set(existing.map(key))
  for (const name of added) {
    const id = key(name)
    if (seen.has(id)) return name.trim()
    seen.add(id)
  }
  return null
}

export function toImportPayload(draft: ImportDraft, catalog: Catalog, existingStarts: string[]): Result<ImportPayload> {
  const name = draft.name.trim()
  if (name === '') return failure('Escribe el nombre de la dieta.', 'name' satisfies ImportField)
  if (name.length > DIET_NAME_MAX) {
    return failure(`El nombre admite hasta ${DIET_NAME_MAX} caracteres.`, 'name' satisfies ImportField)
  }

  if (!isValidISODate(draft.startsOn)) return failure('Elige el día en que empieza.', 'startsOn' satisfies ImportField)
  if (existingStarts.includes(draft.startsOn)) {
    return failure(
      `Ya tienes una dieta que empieza el ${formatDay(draft.startsOn)}. Elige otro día o borra la otra.`,
      'startsOn' satisfies ImportField,
    )
  }

  const problems = findProblems(draft, catalog)
  if (problems.length > 0) {
    const plural = problems.length === 1 ? 'aviso' : 'avisos'
    return failure(`Resuelve ${problems.length} ${plural} antes de guardar.`, 'problems' satisfies ImportField)
  }

  const missingData = foodsNeedingData(draft)
  if (missingData.length > 0) {
    const message =
      missingData.length === 1
        ? `Completa los datos de «${missingData[0].name}».`
        : `Completa los datos de ${missingData.length} alimentos nuevos.`
    return failure(message, 'newFoods' satisfies ImportField)
  }

  const [badUnit] = invalidNewUnits(draft, catalog)
  if (badUnit) {
    const food = catalog.foods.find((candidate) => candidate.id === badUnit.foodId)?.name
    return failure(`Escribe los gramos de «${badUnit.name}» de ${food}: entre 0 y ${UNIT_GRAMS_MAX}.`, 'newUnits' satisfies ImportField)
  }

  // Recortar semanas a propósito (mejora 63) deja fuera esas comidas; en el borrador siguen por si se vuelven a subir.
  const { fileWeeks } = draft
  if (fileWeeks !== undefined) {
    const dropped = (week: number | null) => week !== null && week > draft.rotationWeeks && week <= fileWeeks
    draft = { ...draft, slots: draft.slots.filter((slot) => !dropped(slot.week)) }
  }

  // Solo se guarda lo que la dieta usa: platos nuevos referenciados, y los alimentos y unidades nuevos que usan ellos o la dieta.
  const usedDishes = draft.newDishes.filter((dish) => isDishInUse(draft, dish.draft.id))
  const usedFoods = usedNewFoods(draft)

  const clashingFood = clashingName(
    catalog.foods.map((food) => food.name),
    usedFoods.map((food) => food.name),
    foodKey,
  )
  if (clashingFood) {
    return failure(`Ya tienes un alimento con el nombre «${clashingFood}».`, 'newFoods' satisfies ImportField)
  }

  const foods: Json[] = []
  const units: Json[] = []
  for (const food of usedFoods) {
    // Las unidades añadidas a mano no traen id; las referencias de los platos y la dieta usan su key.
    const withIds = { ...food, units: food.units.map((unit) => ({ ...unit, id: unit.id ?? unit.key })) }
    const result = validateFoodDraft(withIds)
    if (result.error) return failure(`${food.name}: ${result.error.message}`, 'newFoods' satisfies ImportField)
    foods.push(result.data.food)
    for (const unit of result.data.units as Array<{ id?: string; name: string; grams: number }>) {
      units.push({ id: unit.id ?? null, food_id: food.id, name: unit.name, grams: unit.grams })
    }
  }
  for (const unit of usedCatalogUnits(draft, catalog)) {
    units.push({ id: unit.id, food_id: unit.foodId, name: unit.name, grams: unit.grams })
  }

  const clashingDish = clashingName(
    catalog.dishes.map((dish) => dish.name),
    usedDishes.map((dish) => dish.draft.name),
  )
  if (clashingDish) {
    return failure(`Ya tienes un plato con el nombre «${clashingDish}».`, 'newDishes' satisfies ImportField)
  }

  const dishes: Json[] = []
  for (const dish of usedDishes) {
    const result = validateDishDraft(dish.draft)
    if (result.error) return failure(`${dish.draft.name}: ${result.error.message}`, 'newDishes' satisfies ImportField)
    dishes.push({ ...(result.data.dish as Record<string, Json>), ingredients: result.data.ingredients })
  }

  const slots: Json[] = []
  for (const slot of draft.slots) {
    if (slot.week !== null && slot.week > draft.rotationWeeks) {
      return failure(
        `La dieta tiene la semana ${slot.week}: amplíala a ${slot.week} semanas.`,
        'slots' satisfies ImportField,
      )
    }
    if (!slot.isFree && slot.options.length === 0) {
      return failure('Hay una comida sin opciones y sin marcar como libre.', 'slots' satisfies ImportField)
    }
    slots.push({
      id: slot.key,
      meal: slot.meal,
      week: slot.week,
      weekday: slot.weekday,
      is_free: slot.isFree,
      options: slot.options.map((option) => ({
        id: option.key,
        name: option.name,
        description: option.description,
        selected: true,
        items: option.items.map((item) => itemPayload(draft, catalog, item)),
      })),
    })
  }

  return {
    data: {
      foods,
      units,
      dishes,
      diet: {
        name,
        starts_on: draft.startsOn,
        first_meal: draft.firstMeal,
        rotation_weeks: draft.rotationWeeks,
        ...drinkPayload(draft),
        slots,
      },
    },
    error: null,
  }
}
