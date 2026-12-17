import { useCallback, useEffect, useRef, useState } from 'react'
import { LOAD_FAILED } from '@/lib/catalogErrors'
import { fetchDishes, type Dish } from '@/lib/dishes'
import { fetchFoodPresence, type FoodPresence } from '@/lib/foodPresence'
import { fetchFoods, type Food } from '@/lib/foods'
import { fetchStock, type StockItem } from '@/lib/stock'

export type StockData = {
  items: StockItem[]
  foods: Map<string, Food>
  dishes: Map<string, Dish>
  // «Hay / no hay» por alimento.
  presence: Map<string, FoodPresence>
}

export type StockState = {
  // null mientras carga por primera vez.
  data: StockData | null
  loadError: string | null
  // Vuelve a cargar sin vaciar la pantalla; se resuelve con los datos nuevos ya puestos. true si ha ido bien.
  reload: () => Promise<boolean>
}

async function loadStockData(householdId: string): Promise<StockData | null> {
  const [items, foods, dishes, presence] = await Promise.all([
    fetchStock(householdId),
    fetchFoods(householdId, { withHousehold: true }),
    fetchDishes(householdId),
    fetchFoodPresence(householdId),
  ])
  if (!items.data || !foods.data || !dishes.data || !presence.data) return null
  return {
    items: items.data,
    foods: new Map(foods.data.map((food) => [food.id, food])),
    dishes: new Map(dishes.data.map((dish) => [dish.id, dish])),
    presence: presence.data,
  }
}

// Stock y catálogo de la casa para las pantallas de Stock.
export function useStockData(householdId: string | null): StockState {
  const [data, setData] = useState<StockData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  // Cada recarga lleva un número: una respuesta antigua no pisa a una más nueva.
  const latest = useRef(0)

  const reload = useCallback(async () => {
    if (!householdId) return false
    const load = ++latest.current
    const loaded = await loadStockData(householdId)
    if (load !== latest.current) return loaded !== null
    setLoadError(loaded ? null : LOAD_FAILED)
    if (loaded) setData(loaded)
    return loaded !== null
  }, [householdId])

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    loadStockData(householdId).then((loaded) => {
      if (ignore) return
      setLoadError(loaded ? null : LOAD_FAILED)
      if (loaded) setData(loaded)
    })
    return () => {
      ignore = true
    }
  }, [householdId])

  return { data, loadError, reload }
}

// Nombre del envase: el del alimento o el del plato; vacío si el catálogo ya no lo tiene.
export function stockItemName(item: StockItem, data: StockData): string {
  const source = item.foodId === null ? data.dishes.get(item.dishId ?? '') : data.foods.get(item.foodId)
  return source?.name ?? 'Ya no existe'
}
