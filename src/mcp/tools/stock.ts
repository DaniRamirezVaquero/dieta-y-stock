import { LOCATION_LABEL, type StorageLocation } from '@/lib/catalogLabels'
import { fetchDishes, type Dish } from '@/lib/dishes'
import { fetchFoodPresence, type FoodPresence } from '@/lib/foodPresence'
import { formatWanted, wantedQuantity } from '@/lib/householdUnits'
import { fetchFoods, type Food } from '@/lib/foods'
import { fetchStock, type StockItem } from '@/lib/stock'
import { groupByFood, groupQuantityLabel, spoilState } from '@/lib/stockView'
import { normalizeSearch } from '@/lib/text'
import { dataOf, round, type Owner } from '../shared'

export type StockFilter = { search?: string; location?: StorageLocation }
export type StockData = { stock: StockItem[]; foods: Food[]; dishes: Dish[]; presence: Map<string, FoodPresence> }

const packOut = (item: StockItem, openDays: number | null, today: string) => {
  const { deadline } = spoilState(item, openDays, today)
  return {
    id: item.id,
    sitio: LOCATION_LABEL[item.location],
    gramos: round(item.quantity),
    ...(item.openedOn ? { abierto_desde: item.openedOn } : {}),
    ...(item.thawedOn ? { descongelado_el: item.thawedOn } : {}),
    ...(deadline ? { gastar_hasta: deadline } : {}),
  }
}

export function stockOut({ stock, foods, dishes, presence }: StockData, filter: StockFilter, today: string) {
  const wanted = normalizeSearch(filter.search ?? '')
  const matches = (name: string) => normalizeSearch(name).includes(wanted)
  const inPlace = (location: StorageLocation) => !filter.location || location === filter.location
  const items = stock.filter((item) => item.quantity > 0 && inPlace(item.location))
  const dishNames = new Map(dishes.map((dish) => [dish.id, dish.name]))
  const byEye = foods.filter((food) => food.stockMode === 'presence' && inPlace(food.location) && matches(food.name))
  const byEyeNames = (inStock: boolean, household: boolean) =>
    byEye
      .filter((food) => food.household === household && presence.get(food.id)?.inStock === inStock)
      .map((food) => food.name)

  return {
    alimentos: groupByFood(items, new Map(foods.map((food) => [food.id, food])))
      .filter((group) => matches(group.name))
      .map((group) => ({
        alimento: group.name,
        cantidad: groupQuantityLabel(group),
        gramos: round(group.total),
        envases: group.items.map((item) => packOut(item, group.food?.openDays ?? null, today)),
      })),
    platos_preparados: items.flatMap((item) => {
      if (item.dishId === null) return []
      const plato = dishNames.get(item.dishId) ?? 'plato borrado'
      return matches(plato) ? [{ id: item.id, plato, raciones: round(item.quantity, 1), sitio: LOCATION_LABEL[item.location] }] : []
    }),
    a_ojo_hay: byEyeNames(true, false),
    a_ojo_no_hay: byEyeNames(false, false),
    productos_de_casa_hay: byEyeNames(true, true),
    productos_de_casa_no_hay: byEyeNames(false, true),
    productos_de_casa_pedidos: byEye.flatMap((food) => {
      const wanted = food.household && presence.get(food.id)?.inStock !== true ? wantedQuantity(food.householdUnit, presence.get(food.id)) : null
      return wanted ? [{ producto: food.name, cantidad: formatWanted(wanted) }] : []
    }),
  }
}

export async function readStock(owner: Owner, filter: StockFilter, today: string) {
  const [stock, foods, dishes, presence] = await Promise.all([
    fetchStock(owner.householdId),
    fetchFoods(owner.householdId, { withHousehold: true }),
    fetchDishes(owner.householdId),
    fetchFoodPresence(owner.householdId),
  ])
  const data = { stock: dataOf(stock), foods: dataOf(foods), dishes: dataOf(dishes), presence: dataOf(presence) }
  return stockOut(data, filter, today)
}
