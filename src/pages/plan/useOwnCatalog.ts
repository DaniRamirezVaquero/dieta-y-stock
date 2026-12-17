import { useCallback, useEffect, useState } from 'react'
import { fetchDishes, type Dish } from '@/lib/dishes'
import { fetchFoods, type Food } from '@/lib/foods'

export type OwnCatalog = { foods: Food[]; dishes: Dish[] }

const byName = new Intl.Collator('es')

// Platos y alimentos que se pueden poner en una opción propia; los que se crean desde ella se añaden.
export function useOwnCatalog(householdId: string) {
  const [catalog, setCatalog] = useState<OwnCatalog | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let ignore = false
    Promise.all([fetchFoods(householdId), fetchDishes(householdId)]).then(([foods, dishes]) => {
      if (ignore) return
      if (foods.error || dishes.error) setFailed(true)
      else setCatalog({ foods: foods.data, dishes: dishes.data })
    })
    return () => {
      ignore = true
    }
  }, [householdId, attempt])

  const retry = () => {
    setFailed(false)
    setAttempt((count) => count + 1)
  }
  const addFood = useCallback((food: Food) => {
    setCatalog((current) => {
      if (!current) return current
      const foods = [...current.foods.filter((other) => other.id !== food.id), food]
      return { ...current, foods: foods.sort((a, b) => byName.compare(a.name, b.name)) }
    })
  }, [])
  return { catalog, failed, retry, addFood }
}
