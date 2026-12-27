import type { StorageLocation } from '@/lib/catalogLabels'
import { addDays, daysBetween, formatDayRecent, isoWeekday } from '@/lib/dates'
import { WEEKDAY_LABEL } from '@/lib/dietLabels'
import type { MenuEntry } from '@/lib/dayMenu'
import { optionGroups, personEntry, type DayView } from '@/lib/dayView'
import { countingPack } from '@/lib/foodPack'
import { coverageOutsideFreezer } from '@/lib/freezerCoverage'
import type { Food } from '@/lib/foods'
import { mealFoodIds } from '@/lib/mealNeeds'
import { roundToQuarter } from '@/lib/fractions'
import { formatNumber } from '@/lib/nutrition'
import type { StockItem } from '@/lib/stock'
import { PACK_TOLERANCE_G } from '@/lib/thawAmount'
import { pluralizeUnit } from '@/lib/text'

const GRAMS_PER_KG = 1000
// Un resto de un envase de hasta la mitad de lo que usa la comida es un culillo (decisión 28-11-2026).
export const CULILLO_SHARE = 0.5
const COLLATOR = new Intl.Collator('es')

function daysOpen(openedOn: string, today: string): number {
  return Math.max(0, daysBetween(openedOn, today))
}

export function openedText(openedOn: string, today: string): string {
  const days = daysOpen(openedOn, today)
  if (days === 0) return 'Abierto hoy'
  if (days === 1) return 'Abierto ayer'
  return `Abierto hace ${days} días`
}

export type OpenState = {
  // Se estropea al abrirse (el alimento tiene «Abierto dura»); si no, abierto es solo un dato.
  perishable: boolean
  deadline: string | null
  // Toca gastarlo: hoy o mañana es el último día.
  urgent: boolean
}

// `openDays` es `foods.open_days`: null = no caduca al abrirse. El último día es openedOn + openDays.
export function openState(openedOn: string, openDays: number | null, today: string): OpenState {
  if (openDays === null) return { perishable: false, deadline: null, urgent: false }
  const deadline = addDays(openedOn, openDays)
  return { perishable: true, deadline, urgent: today >= addDays(deadline, -1) }
}

// «gástalo hoy», «gástalo mañana», «gástalo antes del viernes» (menos de 7 días) o «gástalo antes del 12 dic».
export function openDeadlineText(deadline: string, today: string): string {
  const days = daysBetween(today, deadline)
  if (days < 0) return 'ya pasó su fecha'
  if (days === 0) return 'gástalo hoy'
  if (days === 1) return 'gástalo mañana'
  if (days < 7) return `gástalo antes del ${WEEKDAY_LABEL[isoWeekday(deadline)].toLowerCase()}`
  return `gástalo antes del ${formatDayRecent(deadline, today)}`
}

export type StockSections = { opened: StockItem[]; prepared: StockItem[]; closed: StockItem[] }

// Los envases de un sitio por sección (abiertos, platos preparados y cerrados), cada una por nombre.
export function stockSections(
  items: StockItem[],
  location: StorageLocation,
  nameOf: (item: StockItem) => string,
): StockSections {
  const byName = (a: StockItem, b: StockItem) => COLLATOR.compare(nameOf(a), nameOf(b))
  const here = items.filter((item) => item.location === location)
  return {
    opened: here.filter((item) => item.dishId === null && item.openedOn !== null).sort(byName),
    prepared: here.filter((item) => item.dishId !== null).sort(byName),
    closed: here.filter((item) => item.dishId === null && item.openedOn === null).sort(byName),
  }
}

// De toda la casa, no solo del sitio que se está viendo. Cuenta alimentos y platos distintos, no envases.
export function stockSummary(items: StockItem[]): { products: number; opened: number } {
  const keyOf = (item: StockItem) => item.foodId ?? `dish:${item.dishId}`
  return {
    products: new Set(items.map(keyOf)).size,
    opened: new Set(items.filter((item) => item.openedOn !== null).map(keyOf)).size,
  }
}

type UnitChoice = { name: string; grams: number }

// Unidad en la que se enseña la cantidad: la de ración si el alimento la tiene; si no, la suelta que trae el envase
// (la elegida o su «Ud»), para no contar un yogur como «¼ pack»; y si no, la de compra.
export function displayUnit(food: Food | undefined): UnitChoice | null {
  if (!food) return null
  const unit = (id: string | null | undefined) => food.units.find((candidate) => candidate.id === id)
  const own = unit(food.portionUnitId) ?? unit(food.openUnitId)
  if (own) return own
  const purchase = unit(food.purchaseUnitId)
  if (!purchase) return null
  const piece = food.units.find((candidate) => candidate.name.trim().toLowerCase() === 'ud' && candidate.grams < purchase.grams)
  return piece ?? purchase
}

function gramsText(grams: number): string {
  if (grams >= GRAMS_PER_KG) return `${formatNumber(grams / GRAMS_PER_KG)} kg`
  return `${formatNumber(Math.round(grams))} g`
}

const WHOLE_UNIT_TOLERANCE = 0.005

// La unidad de ración/compra solo si la cantidad son unidades exactas; si no, null (se muestra en gramos).
export function exactUnit(item: StockItem, food: Food | undefined): UnitChoice | null {
  const unit = displayUnit(food)
  if (!unit) return null
  const count = item.quantity / unit.grams
  return Math.abs(count - Math.round(count)) < WHOLE_UNIT_TOLERANCE ? unit : null
}

// «3 rac.» (plato), «8 ud» / «~2½ latas» (con unidad) o gramos («450 g», «1,4 kg»).
// Con `exactOnly` (página del envase, donde se edita): unidades solo si son exactas y, si no, gramos siempre,
// para que la cabecera y el campo de cantidad hablen en la misma unidad.
export function stockQuantityText(item: StockItem, food: Food | undefined, exactOnly = false): string {
  if (item.dishId !== null) return `${formatNumber(item.quantity, 0)} rac.`
  if (exactOnly) {
    const unit = exactUnit(item, food)
    if (!unit) return `${formatNumber(item.quantity, 2)} g`
    return pluralizeUnit(Math.round(item.quantity / unit.grams), unit.name)
  }
  const unit = displayUnit(food)
  if (unit) {
    const count = roundToQuarter(item.quantity / unit.grams)
    if (count === 0) return gramsText(item.quantity)
    const exact = Math.abs(item.quantity / unit.grams - count) < WHOLE_UNIT_TOLERANCE
    const approx = exact ? '' : '~'
    return `${approx}${pluralizeUnit(count, unit.name)}`
  }
  return gramsText(item.quantity)
}

// «de la nevera» / «en la nevera»: el sitio dentro de una frase.
export const LOCATION_FROM: Record<StorageLocation, string> = {
  pantry: 'de la despensa',
  fridge: 'de la nevera',
  freezer: 'del congelador',
}
export const LOCATION_IN: Record<StorageLocation, string> = {
  pantry: 'en la despensa',
  fridge: 'en la nevera',
  freezer: 'en el congelador',
}

export type StockNotice =
  | {
      kind: 'opened'
      itemId: string
      foodName: string
      location: StorageLocation
      text: string
      // Con «Abierto dura»: se estropea y tiene fecha límite; sin él, solo se dice «usa el abierto».
      perishable: boolean
      deadline: string | null
      // «gástalo antes del viernes» (null si no se estropea).
      deadlineText: string | null
      quantity: number
      // Cantidad que aún debe salir del congelador para esta comida.
      missing: number | null
      // Queda tan poco para lo que usa la comida que se pregunta si se acabó.
      low: boolean
    }
  | {
      kind: 'prepared'
      dishId: string
      dishName: string
      servings: number
      location: StorageLocation
      // Los envases de ese plato en ese sitio: con uno solo el aviso enlaza a él.
      itemIds: string[]
    }

// Las opciones que se comen en esa comida (la de la casa y las propias de quien come en casa). Si todos comen fuera,
// ninguna.
function eatenEntries(entry: MenuEntry, view: DayView): MenuEntry[] {
  if (view.people.length === 0) return [entry]
  const present = view.people.filter((person) => !person.awayMeals.includes(entry.meal))
  if (present.length === 0) return []
  const groups = optionGroups(entry, present)
  // Cada persona la suya: lo que no come no cuenta (foodExclusions.ts).
  const entries = groups.flatMap((group) => group.people.map((person) => personEntry(group.entry, person, view.catalog)))
  return entries.length > 0 ? entries : [entry]
}

// Alimentos que se comen en esa comida: las principales de sus platos y lo fijo que no es un básico. No depende de
// que haya perfil y medida (aún sin cantidades el envase abierto sirve).
export function foodsOfMeal(entry: MenuEntry, view: DayView): Set<string> {
  return new Set(eatenEntries(entry, view).flatMap((eaten) => [...mealFoodIds(eaten, view.catalog)]))
}

// Pasada la hora de cocinar, «usa el abierto» y «tienes raciones preparadas» sobran: queda lo que se estropea abierto
// y «¿Se acabó?». Ya comida (`eaten`), solo «¿Se acabó?»: las fechas eran para acordarse de usarlo antes.
export const afterMealNotices = (notices: StockNotice[], eaten = false): StockNotice[] =>
  notices
    .filter((notice) => notice.kind === 'opened' && (notice.low || (!eaten && notice.perishable)))
    .map((notice) => ({ ...notice, missing: null }))

// Avisos de una comida derivados del stock actual: envases abiertos de lo que lleva y platos ya preparados.
// `usedGrams` (lo que la comida usa de cada alimento) permite marcar los abiertos de los que queda poco.
// `pendingGrams` (lo que usan quienes aún no han comido) es lo que lo de fuera del congelador tiene que cubrir para
// no avisar del abierto congelado; sin él, la comida entera.
export function stockNotices(
  entry: MenuEntry,
  view: DayView,
  stock: StockItem[],
  today: string,
  usedGrams?: ReadonlyMap<string, number>,
  pendingGrams: ReadonlyMap<string, number> | undefined = usedGrams,
): StockNotice[] {
  const foods = foodsOfMeal(entry, view)
  const opened = stock.flatMap((item): StockNotice[] => {
    if (item.foodId === null || item.openedOn === null || !foods.has(item.foodId)) return []
    const food = view.catalog.foods.get(item.foodId)
    if (!food) return []
    const used = usedGrams?.get(item.foodId) ?? 0
    const frozen = item.location === 'freezer' && used > 0
    const pending = pendingGrams?.get(item.foodId) ?? 0
    // Sin nada fuera no hay quien cubra: aunque ya no quede nadie por comer, el culillo congelado sigue preguntando.
    const coverage = frozen ? coverageOutsideFreezer(stock, { foodId: item.foodId }, pending) : null
    if (coverage?.covers) return []
    const freezerMissing = coverage && coverage.outside > 0 ? coverage.missing : null
    const state = openState(item.openedOn, food.openDays, today)
    return [
      {
        kind: 'opened',
        itemId: item.id,
        foodName: food.name,
        location: item.location,
        text: openedText(item.openedOn, today).toLowerCase(),
        perishable: state.perishable,
        deadline: state.deadline,
        deadlineText: state.deadline === null ? null : openDeadlineText(state.deadline, today),
        quantity: item.quantity,
        missing: freezerMissing === null ? null : Math.round(freezerMissing * 10) / 10,
        low: used > 0 && item.quantity <= CULILLO_SHARE * (freezerMissing ?? used),
      },
    ]
  })

  // Los platos preparados se avisan aunque todos coman fuera: están en casa.
  const entries = eatenEntries(entry, view)
  const dishIds = new Set(
    (entries.length > 0 ? entries : [entry]).flatMap((eaten) =>
      (eaten.option?.items ?? []).flatMap((item) => (item.dishId === null ? [] : [item.dishId])),
    ),
  )
  const prepared: StockNotice[] = []
  for (const dishId of dishIds) {
    const dish = view.catalog.dishes.get(dishId)
    if (!dish) continue
    const byLocation = new Map<StorageLocation, { servings: number; itemIds: string[] }>()
    for (const item of stock) {
      if (item.dishId !== dishId) continue
      const here = byLocation.get(item.location) ?? { servings: 0, itemIds: [] }
      byLocation.set(item.location, { servings: here.servings + item.quantity, itemIds: [...here.itemIds, item.id] })
    }
    for (const [location, { servings, itemIds }] of byLocation) {
      prepared.push({ kind: 'prepared', dishId, dishName: dish.name, servings, location, itemIds })
    }
  }
  return [...opened, ...prepared]
}

// Un abierto que ya pasó su fecha no cuenta como que hay, en ningún sitio (misma regla que el aviso: `openState`; el
// día límite sí cuenta). Lo del congelador no se estropea.
export function usableStock(items: StockItem[], foods: ReadonlyMap<string, Pick<Food, 'openDays'>>, today: string): StockItem[] {
  return items.filter((item) => {
    if (item.foodId === null || item.openedOn === null || item.location === 'freezer') return true
    const { deadline } = openState(item.openedOn, foods.get(item.foodId)?.openDays ?? null, today)
    return deadline === null || deadline >= today
  })
}

// Gramos en casa por alimento. Sin los envases comprados para las semanas de compra de `exceptListWeeks`: eso ya
// cuenta como comprado.
export function availableByFood(items: StockItem[], exceptListWeeks?: ReadonlySet<string>): Map<string, number> {
  const grams = new Map<string, number>()
  for (const item of items) {
    if (item.foodId === null || (item.listWeek !== null && exceptListWeeks?.has(item.listWeek))) continue
    grams.set(item.foodId, (grams.get(item.foodId) ?? 0) + item.quantity)
  }
  return grams
}

// Lo que queda en la fila al dar por acabado un envase de lo que va a ojo: de un lote cerrado sale uno solo (la
// unidad suelta del multipack, la de compra o el envase de su producto de Mercadona); uno abierto o suelto se acaba
// entero.
export function afterFinishing(item: StockItem, food: Food | undefined): number {
  const pack = countingPack(food)
  if (item.openedOn !== null || pack === null || pack.grams <= 0 || item.quantity <= pack.grams + PACK_TOLERANCE_G) return 0
  return Math.round((item.quantity - pack.grams) * 100) / 100
}

// Alimentos «hay / no hay» que hay y se guardan en ese sitio, por nombre. No tienen envases.
export function presentFoods(
  foods: Iterable<Food>,
  presence: ReadonlyMap<string, { inStock: boolean }>,
  location: StorageLocation | 'all',
): Food[] {
  return [...foods]
    .filter((food) => food.stockMode === 'presence' && presence.get(food.id)?.inStock === true)
    .filter((food) => location === 'all' || food.location === location)
    .sort((a, b) => COLLATOR.compare(a.name, b.name))
}

// Raciones listas por plato preparado.
export function preparedByDish(items: StockItem[]): Map<string, number> {
  const servings = new Map<string, number>()
  for (const item of items) {
    if (item.dishId === null) continue
    servings.set(item.dishId, (servings.get(item.dishId) ?? 0) + item.quantity)
  }
  return servings
}

export type FoodStockGroup = {
  foodId: string
  food: Food | undefined
  name: string
  items: StockItem[]
  total: number
  locations: StorageLocation[]
  opened: number
}

const LOCATION_ORDER: StorageLocation[] = ['fridge', 'pantry', 'freezer']

// Los envases de alimento con algo dentro, una fila por alimento: total, sitios y cuántos están abiertos.
export function groupByFood(items: StockItem[], foods: ReadonlyMap<string, Food>): FoodStockGroup[] {
  const byFood = new Map<string, StockItem[]>()
  for (const item of items) {
    if (item.foodId === null || item.dishId !== null || item.quantity <= 0) continue
    byFood.set(item.foodId, [...(byFood.get(item.foodId) ?? []), item])
  }
  return [...byFood]
    .map(([foodId, group]): FoodStockGroup => {
      const food = foods.get(foodId)
      return {
        foodId,
        food,
        name: food?.name ?? 'Ya no existe',
        items: group,
        total: group.reduce((sum, item) => sum + item.quantity, 0),
        locations: LOCATION_ORDER.filter((where) => group.some((item) => item.location === where)),
        opened: group.filter((item) => item.openedOn !== null).length,
      }
    })
    .sort((a, b) => COLLATOR.compare(a.name, b.name))
}

// Con envase conocido (formato de compra o producto de Mercadona), lo que va «por envase» se cuenta en envases.
export function groupQuantityText(group: FoodStockGroup): string {
  const { food } = group
  const unit = food?.stockMode === 'by_pack' ? countingPack(food) : null
  if (unit) {
    const packs = group.total / unit.grams
    const count = roundToQuarter(packs)
    if (count > 0) return `${Math.abs(packs - count) < WHOLE_UNIT_TOLERANCE ? '' : '~'}${pluralizeUnit(count, unit.name)}`
  }
  return stockQuantityText({ ...group.items[0], quantity: group.total }, food)
}

const PLACE_NAME: Record<StorageLocation, string> = {
  fridge: 'nevera',
  pantry: 'despensa',
  freezer: 'congelador',
}

// «nevera», «nevera y congelador», «despensa, nevera y congelador», con « · 2 abiertos» si los hay.
export function groupPlaceText(group: FoodStockGroup): string {
  const names = group.locations.map((where) => PLACE_NAME[where])
  const places = names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : (names[0] ?? '')
  if (group.opened === 0) return places
  return `${places} · ${group.opened === 1 ? '1 abierto' : `${group.opened} abiertos`}`
}
