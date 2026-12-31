import { useCallback, useEffect, useRef, useState } from 'react'
import { LOAD_FAILED } from '@/lib/catalogErrors'
import { fetchDishes, type Dish } from '@/lib/dishes'
import { matchFoods } from '@/lib/foodAppearances'
import { fetchFoodPresence, type FoodPresence } from '@/lib/foodPresence'
import { fetchFoods, type Food } from '@/lib/foods'
import { fetchStock, type StockItem } from '@/lib/stock'
import { watchWrites } from '@/lib/dataCache'
import { recall, remember } from '@/lib/screenMemory'
import { useDataVersion } from '@/lib/useDataVersion'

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

// Stock y catálogo de la casa para las pantallas de Stock. `live` (solo la lista): empieza por lo último que se vio y se
// actualiza sola cuando cambian los datos; en los formularios no, para que nada cambie debajo.
export function useStockData(householdId: string | null, { live = false } = {}): StockState {
  const dataVersion = useDataVersion()
  const version = live ? dataVersion : 0
  const memoryKey = `stock|${householdId}`
  const [data, setData] = useState<StockData | null>(() => (live ? recall(memoryKey) : null))
  const [loadError, setLoadError] = useState<string | null>(null)
  // Cada recarga lleva un número: una respuesta antigua no pisa a una más nueva.
  const latest = useRef(0)

  const reload = useCallback(async () => {
    if (!householdId) return false
    const load = ++latest.current
    const { isCurrent } = watchWrites()
    const loaded = await loadStockData(householdId)
    if (load !== latest.current) return loaded !== null
    if (live && loaded) remember(memoryKey, loaded, isCurrent)
    setLoadError(loaded ? null : LOAD_FAILED)
    if (loaded) setData(loaded)
    return loaded !== null
  }, [householdId, live, memoryKey])

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    const { isCurrent } = watchWrites()
    const load = ++latest.current
    loadStockData(householdId).then((loaded) => {
      if (ignore || load !== latest.current) return
      if (live && loaded) remember(memoryKey, loaded, isCurrent)
      setLoadError(loaded ? null : LOAD_FAILED)
      if (loaded) setData(loaded)
    })
    return () => {
      ignore = true
    }
  }, [householdId, live, memoryKey, version])

  return { data, loadError, reload }
}

// Nombre del envase: el del alimento o el del plato; vacío si el catálogo ya no lo tiene.
export function stockItemName(item: StockItem, data: StockData): string {
  const source = item.foodId === null ? data.dishes.get(item.dishId ?? '') : data.foods.get(item.foodId)
  return source?.name ?? 'Ya no existe'
}

const COLLATOR = new Intl.Collator('es')

// Los productos de casa (los que no son comida), por nombre y filtrados por lo escrito.
export function householdProducts(data: StockData, query: string): Food[] {
  const all = [...data.foods.values()].filter((food) => food.household).sort((a, b) => COLLATOR.compare(a.name, b.name))
  return query === '' ? all : matchFoods(all, query)
}
