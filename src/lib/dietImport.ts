import type { FoodCategory, FoodKeeping, IngredientRole, QuantityBasis, StorageLocation, StoreKind } from '@/lib/catalogLabels'
import { MAIN_KIND_FROM_JSON } from '@/lib/mainKinds'
import { defaultDietStart } from '@/lib/dates'
import { proposedDietName } from '@/lib/dietImportValidity'
import type { MealType, RotationWeek, Weekday } from '@/lib/dietLabels'
import { expandRepeats } from '@/lib/dietRepeats'
import type { DietFile } from '@/lib/dietSchema'
import { evenShares, withFoodRangeUnit, type Dish, type DishDraft, type IngredientDraft } from '@/lib/dishes'
import type { Food, FoodDraft, FoodUnit } from '@/lib/foods'
import { formatNumber, parseDecimal } from '@/lib/nutrition'
import { foodKey } from '@/lib/foodNames'
import { proposeHomeDays, proposeOpenDays, proposeStockMode } from '@/lib/stockDefaults'
import { normalizeSearch } from '@/lib/text'
import { sameUnit } from '@/lib/unitNames'

export type Catalog = { foods: Food[]; dishes: Dish[] }

export type Target =
  | { kind: 'dish'; id: string }
  | { kind: 'food'; id: string }
  | { kind: 'missingDish'; name: string }
  | { kind: 'missingFood'; name: string }

// altGroup: los elementos de un mismo «o» (1, 2… dentro de la opción), de los que solo uno está `selected`.
export type ItemDraft = {
  key: string
  target: Target
  amount: number | null
  unitName: string | null
  altGroup: number | null
  selected: boolean
}
export type OptionDraft = { key: string; name: string; description: string; items: ItemDraft[] }
export type SlotDraft = {
  key: string
  meal: MealType
  week: RotationWeek | null
  weekday: Weekday | null
  isFree: boolean
  options: OptionDraft[]
}
// Unidad nueva en un alimento que ya está en el catálogo.
export type NewUnit = { id: string; foodId: string; name: string; grams: number }
// 'ai': lo declaró la IA; 'missing': la revisión lo creó porque nadie lo declaró ni estaba en el catálogo;
// 'manual': lo creó la persona en la revisión desde un plato nuevo.
export type NewFoodOrigin = 'ai' | 'missing' | 'manual'
// Claves de lo que se movió a otro alimento al «usar otro» (elementos e ingredientes), para poder deshacerlo.
// `units`: la unidad que tenía cada elemento o ingrediente (por clave) al cambiar de alimento; null = gramos.
export type FoodReplacement = {
  foodId: string
  itemKeys: string[]
  ingredientKeys: string[]
  units: Record<string, string | null>
}
// Alimento nuevo: sus unidades llevan id (uuid) para poder referenciarlas desde ya.
export type NewFood = FoodDraft & { id: string; origin: NewFoodOrigin; replacement: FoodReplacement | null }
// sources: nombres originales de lo que no se pudo resolver (clave = key del ingrediente).
export type IngredientSource = { food: string | null; unit: string | null }
// Claves de los elementos que se movieron a otro plato al «usar otro», para poder deshacerlo.
export type DishReplacement = { dishId: string; itemKeys: string[] }
// 'ai': lo declaró la IA con receta; 'missing': la dieta lo nombra y nadie lo declaró (se crea vacío en la revisión).
export type NewDishOrigin = 'ai' | 'missing'
export type NewDish = {
  draft: DishDraft & { id: string }
  sources: Record<string, IngredientSource>
  origin: NewDishOrigin
  replacement: DishReplacement | null
}

// Café con leche de cada desayuno (por persona). chosen: la propuesta vale como elección de la casa.
export type ImportDrink = { coffeeFoodId: string | null; milkFoodId: string | null; milkGrams: number; chosen: boolean }

// Un genérico y los nombres de la dieta que han quedado en él.
export type GroupedFoods = { generic: string; from: string[] }

export type ImportDraft = {
  name: string
  startsOn: string
  firstMeal: MealType
  rotationWeeks: RotationWeek
  // Lo que traía el fichero (mejora 63): título para rehacer el nombre propuesto y semanas para avisar al bajarlas.
  // Opcionales: un borrador guardado antes no los tiene.
  fileTitle?: string
  fileWeeks?: RotationWeek
  // null = no se ha propuesto ninguno.
  breakfastDrink: ImportDrink | null
  newFoods: NewFood[]
  newUnits: NewUnit[]
  newDishes: NewDish[]
  reusedDishIds: string[]
  slots: SlotDraft[]
  // Lo que la dieta dejaba elegir y ha quedado en un genérico, para decirlo en la revisión.
  grouped?: GroupedFoods[]
}

export type BuildContext = { today: string; hasPreviousDiet: boolean; newId?: () => string }

export const GRAM_ALIASES = ['g', 'gr', 'gramo', 'gramos', 'ml']

const MEAL_FROM_JSON: Record<string, MealType> = {
  desayuno: 'breakfast',
  media_manana: 'mid_morning',
  almuerzo: 'lunch',
  merienda: 'snack',
  cena: 'dinner',
}
const WEEKDAY_FROM_JSON: Record<string, Weekday> = {
  lunes: 1,
  martes: 2,
  miercoles: 3,
  jueves: 4,
  viernes: 5,
  sabado: 6,
  domingo: 7,
}
const CATEGORY_FROM_JSON: Record<string, FoodCategory> = { proteina: 'protein', hidrato: 'carb', otro: 'other' }
const STORE_FROM_JSON: Record<string, StoreKind> = {
  fruteria: 'greengrocer',
  carniceria: 'butcher',
  mercadona: 'mercadona',
  otra: 'other',
}
const LOCATION_FROM_JSON: Record<string, StorageLocation> = {
  despensa: 'pantry',
  nevera: 'fridge',
  congelador: 'freezer',
}
const KEEPING_FROM_JSON: Record<string, FoodKeeping> = { se_congela: 'freezes', aguanta: 'keeps', semanal: 'weekly' }
const ROLE_FROM_JSON: Record<string, IngredientRole> = {
  proteina_principal: 'main_protein',
  hidrato_principal: 'main_carb',
  periferico: 'peripheral',
  basico: 'staple',
}
const BASIS_FROM_JSON: Record<string, QuantityBasis> = { racion: 'serving', tanda: 'batch' }

export const isGramName = (name: string | null | undefined) =>
  !name || name.trim() === '' || GRAM_ALIASES.includes(normalizeSearch(name))

// null = esa unidad no existe en el alimento; nombre vacío o alias de gramos = gramos.
export function findUnit(
  units: ReadonlyArray<{ id: string; name: string }>,
  name: string | null,
): { kind: 'grams' } | { kind: 'unit'; id: string } | null {
  if (isGramName(name)) return { kind: 'grams' }
  const wanted = normalizeSearch(name ?? '')
  // Manda el nombre exacto; si no, vale el plural o el sinónimo («unidades» es «ud»).
  const unit =
    units.find((candidate) => normalizeSearch(candidate.name) === wanted) ??
    units.find((candidate) => sameUnit(candidate.name, name ?? ''))
  return unit ? { kind: 'unit', id: unit.id } : null
}

const amountText = (amount: number | null) => (amount === null ? '' : String(amount).replace('.', ','))

// Unidades de un alimento (catálogo o nuevo) incluyendo las unidades nuevas añadidas a uno existente.
export function unitsOfFood(draft: ImportDraft, catalog: Catalog, foodId: string): FoodUnit[] {
  const existing = catalog.foods.find((food) => food.id === foodId)?.units ?? []
  const created = draft.newFoods.find((food) => food.id === foodId)?.units ?? []
  const extra = draft.newUnits.filter((unit) => unit.foodId === foodId)
  return [
    ...existing,
    ...created.map((unit) => ({ id: unit.id ?? unit.key, name: unit.name, grams: parseDecimal(unit.grams) ?? 0 })),
    ...extra.map((unit) => ({ id: unit.id, name: unit.name, grams: unit.grams })),
  ]
}

// Catálogo + alimentos nuevos, con las unidades nuevas dentro: lo que necesita IngredientEditor.
// Las unidades de un alimento nuevo (sin las que se añaden aparte).
export const ownUnits = (food: NewFood): FoodUnit[] =>
  food.units.map((unit) => ({ id: unit.id ?? unit.key, name: unit.name, grams: parseDecimal(unit.grams) ?? 0 }))

// Un alimento nuevo como Food: lo que necesitan IngredientEditor y el rango en unidades.
export function newFoodAsFood(food: NewFood, units: FoodUnit[] = ownUnits(food)): Food {
  const unitIdOf = (name: string) => (name.trim() === '' ? null : (units.find((unit) => normalizeSearch(unit.name) === normalizeSearch(name))?.id ?? null))
  return {
    id: food.id,
    name: food.name.trim() || 'Alimento nuevo',
    category: food.category,
    kcal: parseDecimal(food.kcal) ?? 0,
    protein: parseDecimal(food.protein) ?? 0,
    carbs: parseDecimal(food.carbs) ?? 0,
    fat: parseDecimal(food.fat) ?? 0,
    store: food.store,
    location: food.location,
    isStaple: food.isStaple,
    keeping: food.keeping,
    stockMode: food.stockMode,
    openDays: parseDecimal(food.openDays),
    thawNeeded: food.thawNeeded,
    openedLocation: food.openedLocation === '' ? null : food.openedLocation,
    household: false,
    maxServingG: parseDecimal(food.maxServingG),
    mainKind: food.mainKind === '' ? null : food.mainKind,
    portionStepG: parseDecimal(food.portionStepG),
    portionUnitId: unitIdOf(food.portionUnit),
    purchaseStepG: parseDecimal(food.purchaseStepG),
    purchaseUnitId: unitIdOf(food.purchaseUnit),
    mercadonaProduct: null,
    units,
  }
}

// Catálogo + alimentos nuevos, con las unidades nuevas dentro: lo que necesita IngredientEditor.
export function allFoods(draft: ImportDraft, catalog: Catalog): Food[] {
  const existing = catalog.foods.map((food) => ({ ...food, units: unitsOfFood(draft, catalog, food.id) }))
  return [...existing, ...draft.newFoods.map((food) => newFoodAsFood(food, unitsOfFood(draft, catalog, food.id)))]
}

type Lookup<T> = { find: (name: string) => T | undefined; add: (name: string, value: T) => void }

function indexByName<T>(entries: Array<[string, T]>, keyOf: (name: string) => string = normalizeSearch): Lookup<T> {
  const map = new Map(entries.map(([name, value]) => [keyOf(name), value]))
  return {
    find: (name) => map.get(keyOf(name)),
    add: (name, value) => {
      const key = keyOf(name)
      if (!map.has(key)) map.set(key, value)
    },
  }
}

export function buildImportDraft(file: DietFile, catalog: Catalog, context: BuildContext): ImportDraft {
  const newId = context.newId ?? (() => crypto.randomUUID())

  const foodIndex = indexByName<string>(
    catalog.foods.map((food) => [food.name, food.id]),
    foodKey,
  )
  const dishIndex = indexByName<{ id: string; isNew: boolean }>(
    catalog.dishes.map((dish) => [dish.name, { id: dish.id, isNew: false }]),
  )

  // Alimentos nuevos: si ya existe uno con ese nombre se usa el existente; el primero del archivo gana.
  const newFoods: NewFood[] = []
  for (const item of file.alimentos_nuevos) {
    if (foodIndex.find(item.nombre)) continue
    const id = newId()
    foodIndex.add(item.nombre, id)
    const units = item.unidades.map((unit) => {
      const unitId = newId()
      return { key: unitId, id: unitId, name: unit.nombre, grams: formatNumber(unit.gramos) }
    })
    const category = CATEGORY_FROM_JSON[item.tipo]
    const store = STORE_FROM_JSON[item.tienda]
    const location = LOCATION_FROM_JSON[item.ubicacion]
    // El archivo no trae «Cómo se gasta» ni «Abierto dura»: se proponen como al crear un alimento a mano.
    const stockInput = { name: item.nombre, category, store, location }
    const openDays = proposeStockMode(stockInput) === 'presence' ? proposeHomeDays(stockInput) : proposeOpenDays(stockInput)
    newFoods.push({
      id,
      name: item.nombre,
      category,
      kcal: formatNumber(item.kcal),
      protein: formatNumber(item.proteina),
      carbs: formatNumber(item.hidratos),
      fat: formatNumber(item.grasa),
      store,
      location,
      isStaple: item.basico,
      keeping: item.conservacion ? KEEPING_FROM_JSON[item.conservacion] : 'freezes',
      stockMode: proposeStockMode(stockInput),
      openDays: openDays === null ? '' : String(openDays),
      thawNeeded: true,
      openedLocation: '',
      maxServingG: '',
      mainKind: item.tipo_principal ? MAIN_KIND_FROM_JSON[item.tipo_principal] : '',
      portionStepG: '',
      portionUnit: '',
      purchaseStepG: '',
      purchaseUnit: '',
      mercadonaProduct: null,
      units,
      origin: 'ai',
      replacement: null,
    })
  }

  // Unidades nuevas: en un alimento nuevo se añaden a sus unidades; en uno existente, aparte.
  const newUnits: NewUnit[] = []
  const foodsWithUnits = newFoods.map((food) => ({ ...food, units: [...food.units] }))
  for (const item of file.unidades_nuevas) {
    const foodId = foodIndex.find(item.alimento)
    if (!foodId) continue
    const created = foodsWithUnits.find((food) => food.id === foodId)
    const known = created ? created.units : (catalog.foods.find((food) => food.id === foodId)?.units ?? [])
    const duplicate = [...known, ...newUnits.filter((unit) => unit.foodId === foodId)].some(
      (unit) => sameUnit(unit.name, item.nombre),
    )
    if (duplicate) continue
    const id = newId()
    if (created) created.units.push({ key: id, id, name: item.nombre, grams: formatNumber(item.gramos) })
    else newUnits.push({ id, foodId, name: item.nombre, grams: item.gramos })
  }

  const unitLookup = (foodId: string): ReadonlyArray<{ id: string; name: string }> => [
    ...(catalog.foods.find((food) => food.id === foodId)?.units ?? []),
    ...(foodsWithUnits.find((food) => food.id === foodId)?.units.map((unit) => ({ id: unit.id ?? unit.key, name: unit.name })) ?? []),
    ...newUnits.filter((unit) => unit.foodId === foodId),
  ]

  // Platos nuevos: los que ya existen en el catálogo se ignoran y se reutilizan.
  const newDishes: NewDish[] = []
  for (const item of file.platos_nuevos) {
    if (dishIndex.find(item.nombre)) continue
    const id = newId()
    dishIndex.add(item.nombre, { id, isNew: true })
    const sources: Record<string, IngredientSource> = {}
    // Varias principales del mismo tipo: su % si la IA lo da; si no, a partes iguales (el esquema ya garantizó que suman 100).
    const mainShares = (role: string, position: number): string => {
      const group = item.ingredientes.filter((candidate) => candidate.papel === role)
      if (group.length < 2) return '100'
      const given = group[0].porcentaje !== null
      if (given) return amountText(item.ingredientes[position].porcentaje)
      return amountText(evenShares(group.length)[group.indexOf(item.ingredientes[position])])
    }
    const ingredients = item.ingredientes.map((ingredient, position): IngredientDraft => {
      const key = newId()
      const role = ROLE_FROM_JSON[ingredient.papel]
      const isMain = role === 'main_protein' || role === 'main_carb'
      const foodId = foodIndex.find(ingredient.alimento) ?? ''
      const wantsUnit = !isMain && !isGramName(ingredient.unidad)
      const unit = foodId && wantsUnit ? findUnit(unitLookup(foodId), ingredient.unidad ?? null) : null
      const unitId = unit?.kind === 'unit' ? unit.id : ''
      const unresolvedUnit = wantsUnit && unit?.kind !== 'unit' ? (ingredient.unidad ?? null) : null
      if (!foodId || unresolvedUnit) {
        sources[key] = { food: foodId ? null : ingredient.alimento, unit: unresolvedUnit }
      }
      const built: IngredientDraft = {
        key,
        foodId,
        role,
        amount: isMain ? '' : amountText(ingredient.cantidad),
        unitId,
        basis: ingredient.base ? BASIS_FROM_JSON[ingredient.base] : 'serving',
        countsKcal: isMain ? false : (ingredient.cuenta_kcal ?? role === 'peripheral'),
        share: isMain ? mainShares(ingredient.papel, position) : '100',
        minG: isMain ? amountText(ingredient.racion_min_g) : '',
        maxG: isMain ? amountText(ingredient.racion_max_g) : '',
        rangeUnit: null,
        prep: ingredient.corte?.trim().toLowerCase() ?? '',
      }
      // Los huevos que la IA da en gramos se escriben en huevos.
      return withFoodRangeUnit(built, catalog.foods.find((food) => food.id === foodId))
    })
    newDishes.push({
      draft: {
        id,
        name: item.nombre,
        batchFriendly: item.apto_tanda,
        fridgeDays: String(item.dias_nevera),
        steps: item.pasos,
        ingredients,
      },
      sources,
      origin: 'ai',
      replacement: null,
    })
  }

  const reusedDishIds: string[] = []
  type Element = DietFile['comidas'][number]['opciones'][number]['elementos'][number]
  const itemOf = (choice: Element['alternativas'][number], altGroup: number | null, selected: boolean): ItemDraft => {
    let target: Target
    if (choice.plato) {
      const dish = dishIndex.find(choice.plato)
      target = dish ? { kind: 'dish', id: dish.id } : { kind: 'missingDish', name: choice.plato }
      if (dish && !dish.isNew && !reusedDishIds.includes(dish.id)) reusedDishIds.push(dish.id)
    } else {
      const name = choice.alimento ?? ''
      const foodId = foodIndex.find(name)
      target = foodId ? { kind: 'food', id: foodId } : { kind: 'missingFood', name }
    }
    return {
      key: newId(),
      target,
      amount: choice.cantidad,
      unitName: isGramName(choice.unidad) ? null : (choice.unidad ?? null),
      altGroup,
      selected,
    }
  }
  // Cada «o» queda como filas seguidas con el mismo grupo; se come la primera hasta que se elija otra.
  const itemsOf = (elements: Element[]): ItemDraft[] => {
    let groups = 0
    return elements.flatMap((element) => {
      if (element.alternativas.length === 0) return [itemOf(element, null, true)]
      groups += 1
      const group = groups
      return [element, ...element.alternativas].map((choice, index) => itemOf(choice, group, index === 0))
    })
  }
  const slots = expandRepeats(file.comidas).slots.map((slot): SlotDraft => ({
    key: newId(),
    meal: MEAL_FROM_JSON[slot.comida],
    week: slot.semana,
    weekday: slot.dia ? WEEKDAY_FROM_JSON[slot.dia] : null,
    isFree: slot.libre,
    options: slot.opciones.map((option): OptionDraft => ({
      key: newId(),
      name: option.nombre,
      description: option.texto ?? '',
      items: itemsOf(option.elementos),
    })),
  }))

  const startsOn = defaultDietStart(context.today)
  return {
    name: proposedDietName({ fileTitle: file.nombre ?? '', startsOn, rotationWeeks: file.semanas }) ?? '',
    fileTitle: file.nombre ?? '',
    fileWeeks: file.semanas,
    startsOn,
    firstMeal: context.hasPreviousDiet ? 'dinner' : 'breakfast',
    rotationWeeks: file.semanas,
    breakfastDrink: null,
    newFoods: foodsWithUnits,
    newUnits,
    newDishes,
    reusedDishIds,
    slots,
  }
}
