import { useEffect, useMemo, useState } from 'react'
import { addDays, mondayOf, todayISO } from '@/lib/dates'
import type { DietOption } from '@/lib/diets'
import { fetchExtraMeals } from '@/lib/extraMealsApi'
import { fetchMealAdditions } from '@/lib/mealAdditions'
import { dayOptionInfo, type OptionInfo } from '@/lib/planOptionInfo'
import type { PlanWeek } from '@/lib/planWeek'
import { fetchDayData, type DayData } from '@/lib/today'
import { watchWrites } from '@/lib/dataCache'
import { recall, remember } from '@/lib/screenMemory'
import { useDataVersion } from '@/lib/useDataVersion'

// Lo que hace falta para calcular las cantidades y el stock de las opciones: se carga a la vez que la semana y se
// recalcula con los registros de Plan (que pueden ir por delante de la base de datos mientras se guarda).
// Si falla la carga, Plan sigue sin esos datos.
export function usePlanOptionInfo(householdId: string | undefined, monday: string, week: PlanWeek | null, date: string, reloads: number) {
  const [base, setBase] = useState<{ monday: string; data: DayData; current: DayData | null } | null>(() => recall(`planInfo|${householdId}|${monday}`))
  const version = useDataVersion()

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    const { isCurrent } = watchWrites()
    Promise.resolve()
      .then(async () => {
        // Lo de hoy (lo ya comido y, si la semana es futura, lo que se comerá antes) sale de la semana en curso.
        const today = todayISO()
        const needsToday = today !== monday && today < addDays(monday, 7)
        const sunday = addDays(monday, 6)
        const from = today > monday && today <= sunday ? today : monday
        // `fetchDayData` solo trae lo añadido y lo puntual de un día; aquí hacen falta los de toda la semana que queda.
        const [viewed, current, additions, extraMeals] = await Promise.all([
          fetchDayData(householdId, monday),
          needsToday ? fetchDayData(householdId, today) : null,
          fetchMealAdditions(householdId, from, sunday).catch(() => null),
          fetchExtraMeals(householdId, from, sunday).catch(() => null),
        ])
        const data = viewed.data && {
          ...viewed.data,
          additions: additions?.data ?? viewed.data.additions ?? [],
          extraMeals: extraMeals?.data ?? viewed.data.extraMeals ?? [],
        }
        return { data, current: current?.data ?? null }
      })
      .then(({ data, current }) => {
        if (ignore || !data) return
        const next = { monday, data, current }
        remember(`planInfo|${householdId}|${monday}`, next, isCurrent)
        setBase(next)
      })
      .catch(() => undefined)
    return () => {
      ignore = true
    }
  }, [householdId, monday, reloads, version])

  return useMemo((): Map<string, OptionInfo> => {
    const none = new Map<string, OptionInfo>()
    if (!week || !base || base.monday !== week.monday) return none
    const data: DayData = {
      ...base.data,
      plan: week.records,
      dietsById: new Map(week.diets.map((diet) => [diet.id, diet])),
      diets: week.diets,
    }
    const current = base.current
    // En la semana en curso, lo ya apuntado hoy no se vuelve a restar.
    const sameWeek = current !== null && mondayOf(todayISO()) === week.monday
    if (sameWeek) data.confirmations = current.confirmations
    const day = week.days.find((candidate) => candidate.date === date)
    const meals = (day?.meals ?? []).filter((meal) => !meal.slot.isFree).map((meal) => ({ meal: meal.meal, options: meal.slot.options as DietOption[] }))
    try {
      const today = todayISO()
      return dayOptionInfo(data, date, meals, today, sameWeek ? null : current)
    } catch {
      return none
    }
  }, [week, base, date])
}
