import type { StoreKind } from '@/lib/catalogLabels'
import { equivalentsOf, wholeMealsCovered, type FoodSwap } from '@/lib/foodEquivalence'
import type { FoodPresence } from '@/lib/foodPresence'
import { coversNeed, presenceAge } from '@/lib/presenceAge'
import type { Food } from '@/lib/foods'
import { wantedQuantity, type WantedQuantity } from '@/lib/householdUnits'
import type { MercadonaAisle } from '@/lib/mercadona'
import { purchaseFormat, roundPurchase, type PurchaseAmount } from '@/lib/purchaseRounding'
import { MEAL_ORDER, type RotationWeek } from '@/lib/dietLabels'
import { foodPack } from '@/lib/foodPack'
import { emptyNeed, type FoodNeed, type NeedNote, type NeedUse, type CoveredMeal, type NeedsResult, type PersonWithoutTarget } from '@/lib/shoppingNeeds'
import type { StockItem, WeekPurchase } from '@/lib/stock'
import { filterAisles, groupByAisle, type ShoppingAisle } from '@/lib/shoppingAisles'
import { availableByFood, spoilState, usableStock } from '@/lib/stockView'

// Por debajo de esto (un céntimo de gramo) una diferencia es ruido de coma flotante, no una falta.
const GRAMS_TOLERANCE = 0.01
const round2 = (grams: number): number => Math.round(grams * 100) / 100
const settle = (grams: number): number => {
  const rounded = round2(grams)
  return rounded < GRAMS_TOLERANCE ? 0 : rounded
}

// Margen sobre las principales (lo que escala con el objetivo): si las raciones suben a mitad de semana, no falta nada.
export const SHOPPING_MARGIN_DEFAULT = 5
export const SHOPPING_MARGIN_MAX = 20

// Un envase abierto de lo que se usa a ojo cuenta como medio hasta «Se acabó».
export const BY_PACK_OPEN_SHARE = 0.5

export const STORE_ORDER: StoreKind[] = ['greengrocer', 'butcher', 'mercadona', 'other']
const COLLATOR = new Intl.Collator('es')

export type ShoppingRow = {
  foodId: string
  name: string
  store: StoreKind
  // Semana de compra de la fila (el lunes que se manda como list_week al comprar).
  listWeek: string
  // Semanas de compra cuyas compras cuenta esta fila: la suya y, en el grupo principal, las de semanas del rango
  // que ningún otro grupo reclama (lo comprado para esas semanas no vuelve a pedirse ni cuenta como stock).
  purchaseWeeks: string[]
  // null = «a gusto», sin cantidad.
  toBuy: PurchaseAmount | null
  // Gramos comprados para esta semana de compra.
  bought: number
  // Gramos en casa, sin lo comprado para esta lista (en «Compra de la semana N», lo que sobra de las anteriores).
  inStock: number
  checked: boolean
  notes: NeedNote[]
  // Para qué comidas es (vacío en las filas de presencia y de casa).
  uses: NeedUse[]
  // Fila de un alimento «hay / no hay»: se marca sin cantidad; `pieces` orienta con las raciones que pide el plan
  // (null si el alimento no tiene unidad de ración). null en las filas normales.
  presence: { pieces: number | null } | null
  // Producto de la casa (papel higiénico…): no viene del plan, está en la lista mientras no «haya».
  household: boolean
  // Cantidad a comprar de un producto de casa («2 packs»), recordada de la última vez; null/ausente = sin cantidad.
  wanted?: WantedQuantity | null
  // De dónde sale la cantidad (#309); ausente en las filas de presencia y de casa.
  basis?: RowBasis
  // Mejora 87: un equivalente que hay en casa y puede cubrir (o ya cubre) parte de la fila.
  swap?: RowSwap
}
export type RowBasis = {
  // Gramos que piden las puntuales y lo añadido a mano (el resto de la necesidad está en `uses`).
  extraG: number
  manualG: number
  // Lo que suma el margen sobre la falta real.
  marginG: number
  // Lo que cubre un equivalente de casa ya aceptado.
  covered: { name: string; grams: number } | null
  // Manda el mínimo en casa (#248): los envases que quedan y la regla que pide más.
  restock: { count: number; at: number; qty: number; unit: string } | null
}
// `grams`: lo que cubre en comidas enteras (0 = no llega ni para una); `available`: lo que queda de él en casa.
export type RowSwap = { foodId: string; name: string; grams: number; available: number; frozen: boolean; accepted: boolean }
// `aisles`: solo en Mercadona y si se conocen los pasillos; `rows` va entonces en el orden de las secciones.
export type ShoppingStore = { store: StoreKind; rows: ShoppingRow[]; checked: number; aisles?: ShoppingAisle<ShoppingRow>[] }
export type PendingStore = { store: StoreKind; rows: ShoppingRow[]; aisles?: ShoppingAisle<ShoppingRow>[] }
// Lo que no se congela y se compra en su semana: un grupo por semana de compra posterior a la primera.
export type FreshWeek = { monday: string; week: RotationWeek | null; rows: ShoppingRow[]; checked: number }
// `present`: hay en casa un alimento «hay / no hay», sin gramos que enseñar.
// `uses`: las comidas que lo piden (ausente si no lo pide ninguna).
export type CoveredFood = { foodId: string; name: string; inStock: number; present?: boolean; renewable?: boolean; via?: RowSwap; uses?: NeedUse[] }
export type ShoppingList = {
  stores: ShoppingStore[]
  freshWeeks: FreshWeek[]
  covered: CoveredFood[]
  // Platos ya cocinados que cubren una comida de la lista.
  coveredMeals: CoveredMeal[]
  // Filas que esta vez no se compran («Esta vez no»): salen de las pendientes y no cuentan como pendientes.
  skipped: ShoppingRow[]
  // Alguna fila de la lista lleva principales, y por tanto margen.
  hasMargin: boolean
  peopleWithoutTarget: PersonWithoutTarget[]
}
export type ShoppingListInput = {
  needs: NeedsResult
  foods: Map<string, Food>
  stock: StockItem[]
  purchases: WeekPurchase[]
  // Lunes de las semanas de compra; mondays[0] es la clave de la lista.
  mondays: string[]
  weekOf?: (monday: string) => RotationWeek | null
  presence?: ReadonlyMap<string, FoodPresence>
  // % de más sobre lo que escala con el objetivo (ajuste de la casa).
  marginPct?: number
  // Hoy (ISO): con él, un envase abierto cuya fecha límite ya pasó deja de contar como stock disponible.
  today?: string
  // Pasillos de Mercadona (subcategoría → sección); sin ellos, Mercadona va en una sola sección, como el resto.
  aisles?: ReadonlyMap<number, MercadonaAisle>
  // `rowKey` de las filas que esta vez no se compran. Una fila ya comprada se queda en «Comprado»; un producto de la
  // casa tiene su propia X y no se salta.
  skips?: ReadonlySet<string>
  // Equivalentes aceptados o rechazados por la casa (mejora 87).
  swaps?: readonly FoodSwap[]
}

// Clave de una fila: el mismo alimento puede estar en el grupo principal y en «Compra de la semana N».
export const rowKey = (row: Pick<ShoppingRow, 'listWeek' | 'foodId'>) => `${row.listWeek}|${row.foodId}`

type RowResult = { row?: ShoppingRow; covered?: CoveredFood; leftover: number; margin: boolean }

// Mínimo en casa (#248): con `restockAt` envases o menos (el abierto cuenta como medio), los gramos que hay que pedir
// aunque el plan no los necesite; 0 si no toca. Solo lo que va por envases.
function restockGrams(food: Food, inStock: number): number {
  const pack = foodPack(food)
  if (food.stockMode !== 'by_pack' || !pack || food.restockAt == null || food.restockQty == null) return 0
  return inStock <= food.restockAt * pack.grams + GRAMS_TOLERANCE ? round2(food.restockQty * pack.grams) : 0
}

// Una necesidad contra lo que hay en casa y lo ya comprado para su semana de compra. Histéresis: con algo comprado,
// la fila solo vuelve a pedir si el stock no cubre la necesidad sin margen (y entonces repone hasta el margen).
// En formatos enteros (#282) el margen nunca añade un formato: el número de formatos sale de la falta real y el
// margen solo aprovecha el hueco del redondeo; en gramos sueltos se sigue pidiendo el colchón en gramos.
function rowFor(
  need: FoodNeed,
  food: Food,
  inStock: number,
  boughtGrams: number,
  listWeek: string,
  purchaseWeeks: string[],
  marginPct: number,
  restock: number,
  covered: RowBasis['covered'],
): RowResult {
  const bought = round2(boughtGrams)
  // `real`: lo que falta sin margen; `target`: lo que falta con él. Si se compra por formatos enteros, el objetivo
  // es la falta real: aplicar el margen antes de redondear convertiría unos gramos de colchón en un envase más.
  // El mínimo en casa ya viene en gramos de envase y entra en `real`, así que sigue pidiendo sus envases.
  const planned = settle(Math.max(0, need.grams - inStock))
  const real = Math.max(planned, restock)
  const withMarginGrams = Math.max(settle(Math.max(0, need.grams + need.scalableGrams * (marginPct / 100) - inStock)), restock)
  // El margen no crea compras (#309): si lo de casa cubre la necesidad real, solo queda el mínimo en casa.
  const target = planned === 0 ? restock : purchaseFormat(food).kind === 'unit' ? real : withMarginGrams
  const pack = foodPack(food)
  const basis: RowBasis = {
    extraG: need.extraG ?? 0,
    manualG: need.manualG ?? 0,
    marginG: Math.max(0, target - real),
    covered,
    restock:
      restock > 0 && pack && restock >= target
        ? { count: Math.round((inStock / pack.grams) * 2) / 2, at: food.restockAt ?? 0, qty: food.restockQty ?? 0, unit: pack.name }
        : null,
  }
  const notes: NeedNote[] = restock > 0 ? [...need.notes, 'restock'] : need.notes
  const base = { foodId: food.id, name: food.name, store: food.store, listWeek, purchaseWeeks, bought, inStock, notes, uses: need.uses, basis, presence: null, household: false }
  // Lo comprado también se gasta y también sobra: pasa a la semana siguiente igual que lo que ya había en casa.
  const leftover = Math.max(0, inStock + bought - need.grams)
  const withMargin = (row: ShoppingRow): RowResult => ({ row, leftover, margin: need.scalableGrams > 0 && marginPct > 0 })

  if (bought > 0) {
    if (settle(real - bought) > 0) {
      return withMargin({ ...base, toBuy: roundPurchase(settle(target - bought), food), checked: false })
    }
    // Si lo comprado no cae justo en el formato de compra, se enseña tal cual, en gramos.
    const rounded = roundPurchase(bought, food)
    const toBuy = rounded.grams === bought ? rounded : { grams: bought, units: null, unitName: null }
    return withMargin({ ...base, toBuy, checked: true })
  }
  if (target > 0) return withMargin({ ...base, toBuy: roundPurchase(target, food), checked: false })
  if (need.grams === 0 && need.toTaste && inStock === 0) return withMargin({ ...base, toBuy: null, checked: false })
  return {
    covered: inStock > 0 ? { foodId: food.id, name: food.name, inStock } : undefined,
    leftover,
    margin: false,
  }
}

const withUses = (covered: CoveredFood, uses: NeedUse[]): CoveredFood => (uses.length > 0 ? { ...covered, uses } : covered)

// Un alimento «hay / no hay» nunca se reparte por semanas ni lleva cantidad: marcado si lo puso comprado esta lista,
// en casa si se apuntó de otra forma y pendiente si no hay.
function presenceRow(need: FoodNeed, food: Food, presence: FoodPresence | undefined, mondays: string[], today?: string): RowResult {
  // Pasado de días sin renovarse (#280) no cuenta como que hay: vuelve a estar pendiente.
  const age = today === undefined ? null : presenceAge(food, presence, today)
  const have = today === undefined ? presence?.inStock === true : coversNeed(food, presence, today)
  const fromList = presence?.listWeek != null && mondays.includes(presence.listWeek)
  // Lo añadido a mano sale aunque haya.
  if (have && !fromList && !need.notes.includes('extra')) {
    return { covered: { foodId: food.id, name: food.name, inStock: 0, present: true, ...(age ? { renewable: true } : {}) }, leftover: 0, margin: false }
  }
  const portion = food.units.find((unit) => unit.id === food.portionUnitId)
  const row: ShoppingRow = {
    foodId: food.id,
    name: food.name,
    store: food.store,
    listWeek: mondays[0],
    purchaseWeeks: mondays,
    toBuy: null,
    bought: 0,
    inStock: 0,
    checked: have,
    notes: need.notes,
    uses: need.uses,
    presence: { pieces: portion && portion.grams > 0 && need.grams > 0 ? Math.ceil(need.grams / portion.grams) : null },
    household: false,
  }
  return { row, leftover: 0, margin: false }
}

// Un producto de la casa está en la lista mientras no «haya»; si se marcó comprado desde esta lista sigue ahí, marcado,
// y cuando ya estaba en casa por otra vía no sale.
function householdRow(food: Food, presence: FoodPresence | undefined, mondays: string[]): ShoppingRow | null {
  const fromList = presence?.listWeek != null && mondays.includes(presence.listWeek)
  if (presence?.inStock && !fromList) return null
  return {
    foodId: food.id,
    name: food.name,
    store: food.store,
    listWeek: mondays[0],
    purchaseWeeks: mondays,
    toBuy: null,
    bought: 0,
    inStock: 0,
    checked: presence?.inStock === true,
    notes: [],
    uses: [],
    presence: { pieces: null },
    household: true,
    wanted: wantedQuantity(food.householdUnit, presence),
  }
}

// Gramos en casa que cuentan para la compra: lo comprado para esta lista ya cuenta como comprado y el envase abierto
// de lo que se usa a ojo cuenta solo en parte.
function countedStock(
  stock: StockItem[],
  foods: Map<string, Food>,
  mondays: ReadonlySet<string>,
  today?: string,
): Map<string, number> {
  const usable = today === undefined ? stock : usableStock(stock, foods, today)
  const grams = availableByFood(usable, mondays)
  for (const item of usable) {
    if (item.foodId === null || item.openedOn === null || foods.get(item.foodId)?.stockMode !== 'by_pack') continue
    if (item.listWeek !== null && mondays.has(item.listWeek)) continue
    grams.set(item.foodId, (grams.get(item.foodId) ?? 0) - item.quantity * (1 - BY_PACK_OPEN_SHARE))
  }
  return grams
}

// Lo que queda libre de cada alimento de un grupo, una vez cubierto lo que él mismo pide en la lista.
function spareEquivalents(needs: NeedsResult, foods: Map<string, Food>, inStockOf: Map<string, number>): Map<string, number> {
  const spare = new Map<string, number>()
  for (const food of foods.values()) {
    if (!food.equivalenceGroup || food.stockMode === 'presence') continue
    const left = settle((inStockOf.get(food.id) ?? 0) - (needs.needs.get(food.id)?.grams ?? 0))
    if (left > 0) spare.set(food.id, left)
  }
  return spare
}

type Coverage = { need: FoodNeed; swap?: RowSwap }

// El equivalente para lo que falta de una necesidad: el aceptado o, sin decisión, el que más haya en casa. Aceptado,
// descuenta de la necesidad (y del equivalente libre); sin comidas enteras, lo que haya.
function coverWithEquivalent(
  need: FoodNeed,
  food: Food,
  own: number,
  foods: Map<string, Food>,
  spare: Map<string, number>,
  swaps: readonly FoodSwap[],
  frozen: ReadonlySet<string>,
): Coverage {
  const missing = settle(need.grams - own)
  if (missing === 0) return { need }
  const decision = swaps.find((swap) => swap.foodId === food.id)
  const candidates = equivalentsOf(food, foods.values()).filter((other) => (spare.get(other.id) ?? 0) > 0)
  const chosen = decision?.accepted
    ? candidates.find((other) => other.id === decision.useFoodId)
    : candidates.sort((a, b) => (spare.get(b.id) ?? 0) - (spare.get(a.id) ?? 0))[0]
  if (!chosen) return { need }
  const available = spare.get(chosen.id) ?? 0
  const accepted = decision?.accepted === true
  if (!accepted && decision && decision.useFoodId === chosen.id && available <= decision.rejectedGrams + GRAMS_TOLERANCE) return { need }
  const whole = wholeMealsCovered(need.uses, need.grams, own, available)
  const swap: RowSwap = { foodId: chosen.id, name: chosen.name, grams: whole, available, frozen: frozen.has(chosen.id), accepted }
  if (!accepted) return { need, swap }
  const covered = whole > 0 ? whole : Math.min(available, missing)
  spare.set(chosen.id, settle(available - covered))
  // Cubierto del todo, tampoco hay margen que comprar.
  const scalableGrams = covered + GRAMS_TOLERANCE >= missing ? 0 : Math.min(need.scalableGrams, need.grams - covered)
  return { need: { ...need, grams: round2(need.grams - covered), scalableGrams }, swap: { ...swap, grams: covered } }
}

// Necesidad del plan (con el margen de la casa en las principales) − stock en casa − lo comprado para cada semana
// de compra que aún queda en casa, redondeado al formato de compra. Lo «Se compra en su semana» se reparte por
// semana (el stock cubre primero el grupo principal y su sobrante pasa a la semana siguiente); lo demás va
// entero al grupo principal.
export function buildShoppingList({ needs, foods, stock, purchases, mondays, weekOf, presence, aisles, today, skips, swaps = [], marginPct = SHOPPING_MARGIN_DEFAULT }: ShoppingListInput): ShoppingList {
  const inStockOf = countedStock(stock, foods, new Set(mondays), today)
  const boughtOf = new Map<string, number>()
  for (const purchase of purchases) {
    // Lo comprado para esta lista pero ya abierto y caducado no cubre: el mismo criterio que el stock en casa
    // (`usableStock`) y que el aviso de falta. El congelador no caduca y el día límite aún cuenta.
    if (today !== undefined && purchase.location !== 'freezer') {
      const { deadline } = spoilState(purchase, foods.get(purchase.foodId)?.openDays ?? null, today)
      if (deadline !== null && deadline < today) continue
    }
    const key = rowKey({ listWeek: purchase.listWeek, foodId: purchase.foodId })
    boughtOf.set(key, (boughtOf.get(key) ?? 0) + purchase.grams)
  }

  const spare = spareEquivalents(needs, foods, inStockOf)
  const frozen = new Set(stock.flatMap((item) => (item.foodId !== null && item.location === 'freezer' ? [item.foodId] : [])))
  const mainRows: ShoppingRow[] = []
  const freshRows = new Map<string, ShoppingRow[]>()
  const covered: CoveredFood[] = []
  let hasMargin = false
  // Lo que está bajo mínimo entra aunque el plan no lo pida.
  const wantedByPlan = [...needs.needs.values()]
  const onlyRestock = [...foods.values()]
    .filter((food) => !needs.needs.has(food.id) && restockGrams(food, inStockOf.get(food.id) ?? 0) > 0)
    .map((food) => emptyNeed(food.id))
  for (const total of [...wantedByPlan, ...onlyRestock]) {
    const food = foods.get(total.foodId)
    if (!food) continue
    if (food.stockMode === 'presence') {
      const result = presenceRow(total, food, presence?.get(food.id), mondays, today)
      if (result.row) mainRows.push(result.row)
      if (result.covered) covered.push(withUses(result.covered, total.uses))
      continue
    }
    const split = food.keeping === 'weekly' && mondays.length > 1
    // Una necesidad por semana de compra (undefined = esa semana no la pide).
    const groups = mondays.map((monday, index) => ({
      monday,
      need: split ? needs.byWeek.get(monday)?.get(food.id) : index === 0 ? total : undefined,
    }))
    const restock = restockGrams(food, inStockOf.get(food.id) ?? 0)
    // Lo «de su semana» sin nada en la primera también pide ahí su mínimo.
    if (restock > 0) groups[0].need ??= emptyNeed(food.id)
    const claimed = new Set(groups.slice(1).flatMap((group) => (group.need ? [group.monday] : [])))
    let leftover = inStockOf.get(food.id) ?? 0
    let produced = false
    let mainCovered: CoveredFood | undefined
    let via: RowSwap | undefined
    for (const [index, { monday, need }] of groups.entries()) {
      if (!need) continue
      // El grupo principal también cuenta lo comprado para semanas del rango que ningún otro grupo pide.
      const weeks = index === 0 ? mondays.filter((week) => !claimed.has(week)) : [monday]
      const boughtGrams = weeks.reduce((sum, week) => sum + (boughtOf.get(rowKey({ listWeek: week, foodId: food.id })) ?? 0), 0)
      const coverage = coverWithEquivalent(need, food, leftover + boughtGrams, foods, spare, swaps, frozen)
      // Con lo «de su semana» el equivalente cubre en varias: se suman, y vale lo que había libre al empezar.
      if (coverage.swap?.accepted) via = { ...(via ?? coverage.swap), grams: (via?.grams ?? 0) + coverage.swap.grams }
      const accepted = coverage.swap?.accepted ? { name: coverage.swap.name, grams: need.grams - coverage.need.grams } : null
      const result = rowFor(coverage.need, food, leftover, boughtGrams, monday, weeks, marginPct, index === 0 ? restock : 0, accepted)
      if (result.row && !result.row.checked && coverage.swap) result.row.swap = coverage.swap
      leftover = result.leftover
      if (result.row) {
        produced = true
        if (index === 0) mainRows.push(result.row)
        else freshRows.set(monday, [...(freshRows.get(monday) ?? []), result.row])
        if (result.margin) hasMargin = true
      } else if (index === 0) mainCovered = result.covered
    }
    // Sin fila en ningún grupo, lo que hay en casa lo cubre (también un «weekly» sin nada en la primera semana).
    if (!produced) {
      const inStock = inStockOf.get(food.id) ?? 0
      const entry = mainCovered ?? (groups[0].need ? undefined : inStock > 0 ? { foodId: food.id, name: food.name, inStock } : undefined)
      if (via) covered.push(withUses({ foodId: food.id, name: food.name, inStock, via }, total.uses))
      else if (entry) covered.push(withUses(entry, total.uses))
    }
  }

  // Los productos de la casa no salen de ninguna necesidad del plan: entran por ser de casa y no haber.
  for (const food of foods.values()) {
    if (!food.household) continue
    const row = householdRow(food, presence?.get(food.id), mondays)
    if (row) mainRows.push(row)
  }

  const byName = (a: { name: string }, b: { name: string }) => COLLATOR.compare(a.name, b.name)
  // Lo saltado sale de las pendientes antes de repartir por tiendas y semanas.
  const skipped: ShoppingRow[] = []
  const isSkipped = (row: ShoppingRow): boolean => {
    const skip = !row.checked && !row.household && skips?.has(rowKey(row)) === true
    if (skip) skipped.push(row)
    return skip
  }
  const keptMain = mainRows.filter((row) => !isSkipped(row))
  for (const [monday, rows] of freshRows) freshRows.set(monday, rows.filter((row) => !isSkipped(row)))
  mainRows.splice(0, mainRows.length, ...keptMain)
  return {
    stores: STORE_ORDER.flatMap((store): ShoppingStore[] => {
      const ofStore = mainRows.filter((row) => row.store === store).sort(byName)
      if (ofStore.length === 0) return []
      const checked = ofStore.filter((row) => row.checked).length
      if (store !== 'mercadona' || !aisles) return [{ store, rows: ofStore, checked }]
      const grouped = groupByAisle(ofStore, foods, aisles)
      // Si ninguna fila tiene pasillo conocido, un único «Otros» no aporta nada: va como las demás tiendas.
      if (grouped.every((aisle) => aisle.id === null)) return [{ store, rows: ofStore, checked }]
      return [{ store, rows: grouped.flatMap((aisle) => aisle.rows), checked, aisles: grouped }]
    }),
    freshWeeks: [...freshRows.entries()]
      .filter(([, rows]) => rows.length > 0)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([monday, rows]) => ({
        monday,
        week: weekOf?.(monday) ?? null,
        rows: rows.sort(byName),
        checked: rows.filter((row) => row.checked).length,
      })),
    covered: covered.sort(byName),
    coveredMeals: [...needs.coveredMeals].sort((a, b) => a.date.localeCompare(b.date) || MEAL_ORDER.indexOf(a.meal) - MEAL_ORDER.indexOf(b.meal)),
    skipped: skipped.sort(byName),
    hasMargin,
    peopleWithoutTarget: needs.peopleWithoutTarget,
  }
}

// Reparte la lista para usarla en la tienda: cada tienda (y cada pasillo) conserva solo lo que falta y lo ya
// marcado va a un grupo aparte, en el orden de las tiendas.
export function splitBought(
  stores: ShoppingStore[],
  isBought: (row: ShoppingRow) => boolean,
): { pending: PendingStore[]; done: ShoppingRow[] } {
  const pending: PendingStore[] = []
  const done: ShoppingRow[] = []
  for (const group of stores) {
    const rows: ShoppingRow[] = []
    for (const row of group.rows) (isBought(row) ? done : rows).push(row)
    if (rows.length === 0) continue
    const left = (row: ShoppingRow) => !isBought(row)
    pending.push(group.aisles ? { store: group.store, rows, aisles: filterAisles(group.aisles, left) } : { store: group.store, rows })
  }
  return { pending, done }
}

// Lo mismo para «Compra de la semana N»: cada semana conserva solo lo que falta y lo marcado va a `done`
// (que la lista junta con el de las tiendas en «Comprado»).
export function splitFreshWeeks(
  freshWeeks: FreshWeek[],
  isBought: (row: ShoppingRow) => boolean,
): { pending: FreshWeek[]; done: ShoppingRow[] } {
  const pending: FreshWeek[] = []
  const done: ShoppingRow[] = []
  for (const week of freshWeeks) {
    const rows = week.rows.filter((row) => !isBought(row))
    done.push(...week.rows.filter(isBought))
    if (rows.length > 0) pending.push({ ...week, rows })
  }
  return { pending, done }
}
