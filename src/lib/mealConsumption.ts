import { MAX_GRAMS, MAX_SERVINGS, PERSON_MAX_GRAMS, SHARED_MAX_GRAMS } from '@/lib/amountLimits'
import type { MenuEntry } from '@/lib/dayMenu'
import { fixedLines, type Catalog } from '@/lib/dayPortions'
import { homePortions, mealGroups, personEntry, withoutShakeSwap, type DayView, type MealGroup } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import { isByEye } from '@/lib/foods'
import { planBatch, type BatchContext, type BatchCook, type BatchPlan } from '@/lib/mealBatch'
import { additionsOf, shakeGramsIn } from '@/lib/mealAdditionsView'
import type { ConsumptionLine } from '@/lib/mealLogs'
import { fieldUnit, type FieldUnit } from '@/lib/mealUnits'
import { optionHasDish } from '@/lib/planResolve'
import type { StockItem } from '@/lib/stock'
import { availableByFood, displayUnit, preparedByDish } from '@/lib/stockView'
import { pluralizeUnit } from '@/lib/text'

// main: principal propia · fixed: fijo (propio, o de la olla) · shake: batido · added: alimento añadido a mano a la comida
// (fase 36 C) · dish: ración preparada · cook: lo que gasta la tanda que se cocina ahora.
export type LineRole = 'main' | 'fixed' | 'shake' | 'added' | 'dish' | 'cook'
export type ProposalLine = {
  key: string
  target: { foodId: string } | { dishId: string }
  name: string
  // Gramos, o raciones si es un plato preparado.
  quantity: number
  unit: 'g' | 'servings'
  // «2 ud» si son unidades exactas de la unidad de ración o de compra del alimento.
  hint: string | null
  // La unidad casera de la que viene la cantidad («puñado», 30 g), si toda la línea viene en ella:
  // la fila la enseña junto a los gramos que descuenta, recalculada con lo escrito (mejora 129).
  householdUnit?: FieldUnit | null
  // La unidad en que va el campo («¼ aguacate», «2 yogures»); null = en gramos.
  fieldUnit?: FieldUnit | null
  // Cuántas de las personas que comen ahora entran en la cantidad (las raciones guardadas de una tanda no cuentan).
  diners: number
  // De quién es la salida; null = de la comida (la olla o la tanda).
  owner: string | null
  role: LineRole
  // Los ingredientes que suma una línea de principales (role 'main'): sus gramos se corrigen uno a uno.
  ingredientIds?: string[]
  // Issue 244: lo que sale en vez de otro alimento que su dueño no come.
  replaces?: string
  // Issue 290: alimento suelto de la opción. Se corrige en la tarjeta de su persona, como las
  // principales, y en «Sale del stock» solo se enseña.
  loose?: boolean
  // Issue 290: la cantidad (o parte de ella) es la estimación de un «a gusto» sin gramos en el plan.
  estimated?: boolean
}
export type Proposal = {
  lines: ProposalLine[]
  batch: BatchCook | null
  // Quienes comen ahora de la olla o de la tanda de la comida.
  sharers: string[]
}

const COLLATOR = new Intl.Collator('es')
const DECIMALS_FACTOR = 10
const WHOLE_UNIT_TOLERANCE = 0.005
// Por debajo de esta diferencia (g) los gramos son los de la unidad casera mostrada.
const SAME_GRAMS = 0.06

export { MAX_GRAMS, MAX_SERVINGS }

// El tope de una línea en gramos: la de una persona, o la de la olla (sin dueño).
export const maxLineGrams = (line: { owner: string | null }): number => (line.owner === null ? SHARED_MAX_GRAMS : PERSON_MAX_GRAMS)

// «g», «ración» o «raciones» según la cantidad.
export function quantityLabel(line: ProposalLine, quantity = line.quantity): string {
  return line.unit === 'servings' ? pluralizeUnit(quantity, 'ración').replace(/^\S+\s/, '') : 'g'
}

const round1 = (value: number) => Math.round(value * DECIMALS_FACTOR) / DECIMALS_FACTOR

function unitHint(grams: number, catalog: Catalog, foodId: string): string | null {
  const unit = displayUnit(catalog.foods.get(foodId))
  if (!unit) return null
  const count = grams / unit.grams
  return Math.abs(count - Math.round(count)) < WHOLE_UNIT_TOLERANCE ? pluralizeUnit(Math.round(count), unit.name) : null
}

// La unidad casera de la que viene una cantidad («puñado», 30 g): solo si toda la línea viene en ella.
type HouseholdUnit = { name: string; grams: number }

const householdOf = (unitName: string | null, unitGrams: number | null): HouseholdUnit | null =>
  unitName !== null && unitGrams !== null && unitGrams > 0 ? { name: unitName, grams: unitGrams } : null

const mainHousehold = (main: { grams: number; units?: number | null; unitName?: string | null }): HouseholdUnit | null =>
  main.units != null && main.units > 0 && main.unitName ? householdOf(main.unitName, main.grams / main.units) : null

const dishIdsOf = (entry: MenuEntry): string[] => [
  ...new Set((entry.option?.items ?? []).flatMap((item) => (item.dishId === null ? [] : [item.dishId]))),
]

function dishOfIngredients(entry: MenuEntry, catalog: Catalog): Map<string, string> {
  return new Map(
    dishIdsOf(entry).flatMap((dishId) =>
      (catalog.dishes.get(dishId)?.ingredients ?? []).map((ingredient) => [ingredient.id, dishId] as const),
    ),
  )
}

const idsOf = (group: MealGroup) => group.people.map((person) => person.member.userId)

// Issue 300: quien cambia un ingrediente de un plato no gasta su ración preparada (clave «persona:plato»).
export const freshKey = (userId: string, dishId: string) => `${userId}:${dishId}`

// Los platos preparados que cubren cada grupo; las raciones listas se van gastando grupo a grupo.
function coverByPrepared(groups: MealGroup[], prepared: Map<string, number>, fresh: ReadonlySet<string>): Array<Set<string>> {
  const left = new Map(prepared)
  return groups.map(
    ({ entry, people }) =>
      new Set(
        dishIdsOf(entry).filter((dishId) => {
          const servings = left.get(dishId) ?? 0
          const needed = people.filter((person) => !fresh.has(freshKey(person.member.userId, dishId))).length
          if (needed === 0 || servings < needed) return false
          left.set(dishId, servings - needed)
          return true
        }),
      ),
  )
}

type Total = {
  role: LineRole
  id: string
  owner: string | null
  quantity: number
  covers: Set<string>
  ingredientIds: string[]
  // La unidad casera común a todo lo sumado; null si viene en gramos o mezclado (mejora 129).
  household: HouseholdUnit | null
  replaces?: string
  loose?: boolean
  estimated?: boolean
}

const sameHousehold = (a: HouseholdUnit | null, b: HouseholdUnit | null): HouseholdUnit | null =>
  a !== null &&
  b !== null &&
  a.name.toLocaleLowerCase('es') === b.name.toLocaleLowerCase('es') &&
  Math.abs(a.grams - b.grams) <= SAME_GRAMS
    ? a
    : null

// Lo que sale, sumado por papel, alimento (o plato) y dueño, y quién de los que comen entra en cada cantidad.
class Totals {
  readonly lines = new Map<string, Total>()
  // Plato → opción que ya ha puesto lo de su olla.
  private readonly pots = new Map<string, string>()

  add(
    role: LineRole,
    id: string,
    owner: string | null,
    quantity: number,
    who: string[],
    household: HouseholdUnit | null = null,
    replaces?: string,
    flags: { loose?: boolean; estimated?: boolean } = {},
  ) {
    const key = `${role}:${id}:${owner ?? 'meal'}`
    const existing = this.lines.get(key)
    const total =
      existing ?? { role, id, owner, quantity: 0, covers: new Set<string>(), ingredientIds: [], household }
    const next = {
      ...total,
      quantity: total.quantity + quantity,
      covers: new Set([...total.covers, ...who]),
      household: existing ? sameHousehold(total.household, household) : household,
      ...(replaces ? { replaces } : {}),
      ...(flags.loose ? { loose: true } : {}),
      ...(flags.estimated ? { estimated: true } : {}),
    }
    this.lines.set(key, next)
    return { key, next }
  }

  addMain(
    main: { ingredientId: string; foodId: string; grams: number; units?: number | null; unitName?: string | null; replaces?: string },
    userId: string,
  ) {
    const { key, next } = this.add('main', main.foodId, userId, main.grams, [userId], mainHousehold(main), main.replaces)
    this.lines.set(key, { ...next, ingredientIds: [...next.ingredientIds, main.ingredientId] })
  }

  // Lo de una olla sale una sola vez: si dos opciones llevan el mismo plato, solo cuenta la primera.
  addPot(
    role: LineRole,
    pot: { dishId: string; optionId: string },
    foodId: string,
    grams: number,
    who: string[],
    household: HouseholdUnit | null = null,
    replaces?: string,
  ) {
    const first = this.pots.get(pot.dishId) ?? pot.optionId
    this.pots.set(pot.dishId, first)
    this.add(role, foodId, null, first === pot.optionId ? grams : 0, who, household, replaces)
  }
}

type Cooking = { plan: BatchPlan; groups: Set<MealGroup> }

// La tanda que se cocina ahora: solo si nadie ha comido aún de la olla, alguien come una opción con su plato y no hay
// raciones listas para ella.
function cookingNow(input: ProposalInput, groups: MealGroup[], covered: Array<Set<string>>): Cooking | null {
  const { batch, view, meal, date, started } = input
  if (!batch || started) return null
  const cooking = groups.filter(
    (group, index) => optionHasDish(group.entry.option, batch.dishId) && !covered[index].has(batch.dishId),
  )
  if (cooking.length === 0) return null
  const plan = planBatch({ batch, view, eating: cooking.flatMap(idsOf), meal, date })
  return plan ? { plan, groups: new Set(cooking) } : null
}

type GroupInput = {
  group: MealGroup
  covered: Set<string>
  cooking: Cooking | null
  started: boolean
  fresh: ReadonlySet<string>
}

// Lo de quienes comen esa opción: la ración preparada de cada uno, sus principales (las de la tanda, por todas sus
// raciones y a la olla), su batido y lo fijo, cada cual con lo que come (foodExclusions.ts).
function addGroup(totals: Totals, { group, covered, cooking, started, fresh }: GroupInput, catalog: Catalog) {
  const { entry, people } = group
  const batchDishId = cooking?.groups.has(group) ? cooking.plan.cook.dishId : null
  const dishOfIngredient = dishOfIngredients(entry, catalog)
  const ids = idsOf(group)

  for (const person of people) {
    const userId = person.member.userId
    const ready = readyFor(userId, covered, fresh)
    for (const dishId of ready) totals.add('dish', dishId, userId, 1, [userId])
    if (person.portions === null) continue
    for (const main of person.portions.meals[entry.meal]?.mains ?? []) {
      const dishId = dishOfIngredient.get(main.ingredientId) ?? null
      if (dishId !== null && ready.has(dishId)) continue
      if (dishId !== null && dishId === batchDishId) {
        const servings = cooking?.plan.servingsOf.get(userId) ?? 0
        totals.add('cook', main.foodId, null, main.grams * servings, [userId], mainHousehold(main), main.replaces)
      } else totals.addMain(main, userId)
    }
    // Un batido añadido en la comida del comodín sustituye su dosis; en otra comida es el único (mealAdditionsView.ts).
    const shake = shakeGramsIn(person, entry.meal)
    if (shake) totals.add('shake', shake.foodId, userId, shake.grams, [userId])
    for (const added of additionsOf(person, entry.meal)) {
      if (added.kind === 'protein') totals.add('added', added.foodId, userId, added.grams, [userId])
    }
  }

  const optionId = entry.option?.id ?? ''
  people.forEach((person, index) => {
    const userId = person.member.userId
    const own = personEntry(entry, person, catalog)
    const ready = readyFor(userId, covered, fresh)
    // Issues 290 y 356: lo suelto de la opción, lleve o no plato al lado, se corrige en la tarjeta de su persona;
    // si va «a gusto», sale con los gramos estimados (los que ya cuentan en los macros y en la compra).
    for (const line of fixedLines(own, catalog)) {
      const { dishId, foodId, replaces } = line
      // estimatedG solo lo llevan los sueltos (dishLines lo deja en null).
      const grams = line.grams ?? line.estimatedG
      if (line.isStaple || grams === null || (dishId !== null && ready.has(dishId))) continue
      const household = householdOf(line.unitName, line.unitGrams)
      // Solo las líneas de un plato van «para varios días» (la olla, de la primera persona) o a la tanda.
      if (dishId !== null && line.basis === 'batch') {
        if (!started && index === 0) totals.addPot('fixed', { dishId, optionId }, foodId, grams, ids, household, replaces)
        // Lo de cada ración de la tanda se suma persona a persona (addSaved).
      } else if (!(cooking && dishId !== null && dishId === batchDishId)) {
        totals.add('fixed', foodId, userId, grams, [userId], household, replaces, {
          loose: dishId === null,
          estimated: line.grams === null,
        })
      }
    }
  })
}

// De los platos cubiertos del grupo, los que esa persona toma de su ración preparada.
const readyFor = (userId: string, covered: Set<string>, fresh: ReadonlySet<string>) =>
  new Set([...covered].filter((dishId) => !fresh.has(freshKey(userId, dishId))))

// Las raciones de la tanda de cada persona: lo fijo por ración de todas y, de quien no come de ella ahora, sus
// principales de ese plato, con la opción que lo lleva (la suya de hoy si lo tiene; si no, la de quienes cocinan).
function addSaved(totals: Totals, input: ProposalInput, cooking: Cooking) {
  const { view, meal } = input
  const dishId = cooking.plan.cook.dishId
  const [first] = cooking.groups
  const eatingIds = new Set([...cooking.groups].flatMap(idsOf))

  for (const person of view.people) {
    const userId = person.member.userId
    const servings = cooking.plan.servingsOf.get(userId) ?? 0
    if (servings === 0) continue
    const eating = eatingIds.has(userId)
    const own = person.planMenu.find((entry) => entry.meal === meal)
    const group = [...cooking.groups].find((item) => item.people.some((other) => other.member.userId === userId))
    const entry = personEntry(group?.entry ?? (own && optionHasDish(own.option, dishId) ? own : first.entry), person, view.catalog)
    for (const line of fixedLines(entry, view.catalog)) {
      if (line.dishId !== dishId || line.basis === 'batch' || line.isStaple || line.grams === null) continue
      const who = eating ? [userId] : []
      totals.add('cook', line.foodId, null, line.grams * servings, who, householdOf(line.unitName, line.unitGrams), line.replaces)
    }
    if (eating) continue
    const menu = person.planMenu.map((item) => (item.meal === meal ? entry : item))
    const dishOfIngredient = dishOfIngredients(entry, view.catalog)
    for (const main of homePortions(view, withoutShakeSwap(person), meal, menu)?.meals[meal]?.mains ?? []) {
      if (dishOfIngredient.get(main.ingredientId) === dishId) {
        totals.add('cook', main.foodId, null, main.grams * servings, [], mainHousehold(main), main.replaces)
      }
    }
  }
}

function toLine(key: string, total: Total, catalog: Catalog): ProposalLine | null {
  const { role, id, owner, covers } = total
  const common = { key, owner, role, diners: covers.size, ...(total.replaces ? { replaces: total.replaces } : {}) }
  if (role === 'dish') {
    const dish = catalog.dishes.get(id)
    return dish
      ? { ...common, target: { dishId: id }, name: dish.name, quantity: total.quantity, unit: 'servings', hint: null }
      : null
  }
  const food = catalog.foods.get(id)
  const quantity = round1(total.quantity)
  // Lo «a ojo» no sale del stock al confirmar: la leche baja con «Se acabó» y la fruta es «hay / no hay».
  // Una principal a 0 g se queda: al confirmar se puede decir que sí se comió.
  if (!food || quantity < 0 || (quantity === 0 && role !== 'main') || isByEye(food)) return null
  // El batido se escribe siempre en gramos, sin cacitos.
  const inGrams = role === 'shake'
  const field = inGrams ? null : fieldUnit(food, quantity)
  const hint = inGrams ? null : unitHint(quantity, catalog, id)
  const ingredients = role === 'main' ? { ingredientIds: total.ingredientIds } : {}
  return {
    ...common,
    ...ingredients,
    ...(total.loose ? { loose: true } : {}),
    ...(total.estimated ? { estimated: true } : {}),
    target: { foodId: id },
    name: food.name,
    quantity,
    unit: 'g',
    hint,
    fieldUnit: field,
    householdUnit: inGrams ? null : total.household,
  }
}

// Primero lo de cada persona (en su orden) y al final lo de la comida; dentro, los platos antes que los alimentos.
function sortLines(lines: ProposalLine[], view: DayView): ProposalLine[] {
  const order = view.people.map((person) => person.member.userId)
  const rank = (line: ProposalLine) => (line.owner === null ? order.length : order.indexOf(line.owner))
  const kind = (line: ProposalLine) => ('dishId' in line.target ? 0 : 1)
  return lines.sort((a, b) => rank(a) - rank(b) || kind(a) - kind(b) || COLLATOR.compare(a.name, b.name))
}

// Lo aceptado como equivalente sale de él mientras quede; lo que no alcance, de lo que pide la dieta.
function swapped(lines: ProposalLine[], view: DayView, stock: StockItem[]): ProposalLine[] {
  if (!view.swaps?.size) return lines
  const left = availableByFood(stock)
  return lines.flatMap((line) => {
    if (!('foodId' in line.target) || line.unit !== 'g') return [line]
    const useId = view.swaps?.get(line.target.foodId)
    // Un equivalente que su dueño (o alguien de la casa, si es de la olla) no come no sirve.
    const refused = view.people.some(
      (person) => (line.owner === null || line.owner === person.member.userId) && useId !== undefined && person.exclusions?.own.has(useId),
    )
    const use = useId === undefined || refused ? undefined : view.catalog.foods.get(useId)
    const taken = use ? Math.min(left.get(use.id) ?? 0, line.quantity) : 0
    if (!use || taken <= 0) return [line]
    left.set(use.id, (left.get(use.id) ?? 0) - taken)
    // En gramos: las unidades caseras de la dieta son del otro alimento.
    const plain = { hint: null, fieldUnit: null, householdUnit: null }
    const rest = round1(line.quantity - taken)
    const swap = { ...line, ...plain, target: { foodId: use.id }, name: use.name, quantity: round1(taken) }
    return rest > 0 ? [{ ...swap, key: `${line.key}:swap` }, { ...line, ...plain, quantity: rest }] : [swap]
  })
}

type ProposalInput = {
  meal: MealType
  view: DayView
  eaters: string[]
  stock: StockItem[]
  batch: BatchContext | null
  date: string
  // Alguien ya comió de la olla de esta comida: ni olla ni tanda otra vez.
  started: boolean
  // Claves freshKey: platos que esa persona no toma de una ración preparada.
  fresh?: ReadonlySet<string>
}

// ¿Su opción lleva algo de olla? Un fijo «para varios días» o el plato de la tanda.
const hasPot = ({ entry, people }: MealGroup, batch: BatchContext | null, catalog: Catalog) =>
  (batch !== null && optionHasDish(entry.option, batch.dishId)) ||
  fixedLines(personEntry(entry, people[0], catalog), catalog).some(
    (line) => line.basis === 'batch' && line.dishId !== null && line.grams !== null && !line.isStaple,
  )

// Lo que sale del stock en una comida, persona a persona: los platos preparados que la cubren y los alimentos de los
// demás platos. Solo cuentan quienes comen (`eaters`), cada uno con su opción. Es la versión de una sola comida de
// computeNeeds (shoppingNeeds.ts). Con tanda, sale la tanda entera (ver mealBatch.ts).
export function consumptionProposal(input: ProposalInput): Proposal {
  const { meal, view, eaters, stock, batch, started, fresh = new Set<string>() } = input
  const catalog = view.catalog
  const groups = eaters.length === 0 ? [] : mealGroups(view, meal, eaters)
  if (groups.length === 0) return { lines: [], batch: null, sharers: [] }

  const covered = coverByPrepared(groups, preparedByDish(stock), fresh)
  const cooking = cookingNow(input, groups, covered)
  const totals = new Totals()
  groups.forEach((group, index) => addGroup(totals, { group, covered: covered[index], cooking, started, fresh }, catalog))
  if (cooking) addSaved(totals, input, cooking)

  // Los sustitutos también son de la tanda: con ellos se sabe si de verdad se cocinó (mealBatch.ts).
  const substitutes = [...totals.lines.values()].filter((total) => total.role === 'cook' && total.replaces).map((total) => total.id)
  const cook = cooking && substitutes.length > 0 ? { ...cooking.plan.cook, substitutes } : (cooking?.plan.cook ?? null)
  const lines = swapped(
    [...totals.lines].flatMap(([key, total]) => toLine(key, total, catalog) ?? []),
    view,
    stock,
  )
  // Con la olla ya empezada, come de ella quien tiene una opción que la lleva; si no, quien entra en lo que sale ahora.
  const sharers = started
    ? groups.filter((group) => hasPot(group, batch, catalog)).flatMap(idsOf)
    : [...totals.lines.values()].filter((total) => total.owner === null).flatMap((total) => [...total.covers])
  // Quien cocina la tanda come de ella aunque no tenga objetivo (ni, por tanto, ración contada).
  const cooks = cooking ? [...cooking.groups].flatMap(idsOf) : []
  return {
    lines: sortLines(lines, view),
    batch: cook,
    sharers: [...new Set([...sharers, ...cooks])],
  }
}

// Gramos de cada alimento que usa una comida, contando a quienes no están fuera. Sin tanda: es la ración de hoy.
// Con `onlyPending`, solo quienes aún no tienen registro: lo de quien ya comió ya salió del stock.
export function mealUsage(entry: MenuEntry, view: DayView, date: string, { onlyPending = false } = {}): Map<string, number> {
  const logged = new Set(
    onlyPending
      ? view.confirmations
          .filter((item) => item.date === date && item.meal === entry.meal)
          .flatMap((item) => item.logs.map((log) => log.userId))
      : [],
  )
  const eaters = view.people
    .filter((person) => !person.awayMeals.includes(entry.meal) && !logged.has(person.member.userId))
    .map((person) => person.member.userId)
  const input = { meal: entry.meal, view, eaters, stock: view.stock, batch: null, date, started: false }
  const usage = new Map<string, number>()
  for (const { target, quantity } of consumptionProposal(input).lines) {
    if ('foodId' in target) usage.set(target.foodId, round1((usage.get(target.foodId) ?? 0) + quantity))
  }
  return usage
}

// Lo que de verdad resta del stock: fuera los alimentos «a ojo», que solo cuentan en los macros.
export function withoutByEye(lines: ConsumptionLine[], catalog: Catalog): ConsumptionLine[] {
  return lines.filter((line) => {
    const food = 'foodId' in line ? catalog.foods.get(line.foodId) : undefined
    return !food || !isByEye(food)
  })
}
