import { useEffect, useState } from 'react'
import { DEFAULT_MEAL_TIMES, type MealTimes } from '@/lib/mealSchedule'
import { fetchMealTimes } from '@/lib/profiles'
import { watchWrites } from '@/lib/dataCache'
import { recall, remember } from '@/lib/screenMemory'
import { useDataVersion } from '@/lib/useDataVersion'

export type MealTimesState = {
  times: MealTimes
  // false solo mientras se espera al servidor: sin casa o usuario, o si la carga falla, también vale true.
  loaded: boolean
}

type Fetched = { key: string; times: MealTimes }

// El horario de comidas de quien mira «Hoy». Mientras carga, o si falla, valen las horas por defecto (sin aviso).
export function useMealTimes(householdId: string | null, userId: string | null): MealTimesState {
  const key = householdId && userId ? `${householdId}|${userId}` : null
  const [fetched, setFetched] = useState<Fetched | null>(() => recall(`mealTimes|${key}`))
  const version = useDataVersion()

  useEffect(() => {
    if (!householdId || !userId || !key) return
    let ignore = false
    const { isCurrent } = watchWrites()
    fetchMealTimes(householdId, userId)
      .then(({ data }) => data ?? DEFAULT_MEAL_TIMES)
      .catch(() => DEFAULT_MEAL_TIMES)
      .then((times) => {
        if (ignore) return
        const next = { key, times }
        remember(`mealTimes|${key}`, next, isCurrent)
        setFetched(next)
      })
    return () => {
      ignore = true
    }
  }, [householdId, userId, key, version])

  if (key === null) return { times: DEFAULT_MEAL_TIMES, loaded: true }
  if (fetched?.key === key) return { times: fetched.times, loaded: true }
  return { times: DEFAULT_MEAL_TIMES, loaded: false }
}
