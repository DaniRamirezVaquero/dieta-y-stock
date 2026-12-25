import { useCallback, useEffect, useState } from 'react'
import { requireFreshData } from '@/lib/dataCache'
import { fetchDishes, type Dish } from '@/lib/dishes'
import { fetchFoods, type Food } from '@/lib/foods'
import { fetchOwnOptions, type OwnOption } from '@/lib/ownOption'

export type OwnCatalog = { foods: Food[]; dishes: Dish[]; own: OwnOption[] }

const byName = new Intl.Collator('es')

// Platos y alimentos que se pueden poner en una opción propia (los que se crean desde ella se añaden) y las propias de
// la casa, para avisar de un nombre repetido. Si estas no cargan, la base lo avisa al guardar.
export function useOwnCatalog(householdId: string) {
  const [catalog, setCatalog] = useState<OwnCatalog | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let ignore = false
    // De aquí sale lo que se guarda en la opción.
    requireFreshData()
    Promise.all([fetchFoods(householdId), fetchDishes(householdId), fetchOwnOptions(householdId)]).then(
      ([foods, dishes, own]) => {
        if (ignore) return
        if (foods.error || dishes.error) setFailed(true)
        else setCatalog({ foods: foods.data, dishes: dishes.data, own: own.data ?? [] })
      },
    )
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
  const addDish = useCallback((dish: Dish) => {
    setCatalog((current) => {
      if (!current) return current
      const dishes = [...current.dishes.filter((other) => other.id !== dish.id), dish]
      return { ...current, dishes: dishes.sort((a, b) => byName.compare(a.name, b.name)) }
    })
  }, [])
  return { catalog, failed, retry, addFood, addDish }
}
