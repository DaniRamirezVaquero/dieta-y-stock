import { useEffect, useMemo, useState } from 'react'
import { todayISO } from '@/lib/dates'
import type { DietOption } from '@/lib/diets'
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
  const [base, setBase] = useState<{ monday: string; data: DayData } | null>(() => recall(`planInfo|${householdId}|${monday}`))
  const version = useDataVersion()

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    const { isCurrent } = watchWrites()
    Promise.resolve()
      .then(() => fetchDayData(householdId, monday))
      .then(({ data }) => {
        if (ignore || !data) return
        const next = { monday, data }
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
    const day = week.days.find((candidate) => candidate.date === date)
    const meals = (day?.meals ?? []).filter((meal) => !meal.slot.isFree).map((meal) => ({ meal: meal.meal, options: meal.slot.options as DietOption[] }))
    try {
      const today = todayISO()
      return dayOptionInfo(data, date, meals, today)
    } catch {
      return none
    }
  }, [week, base, date])
}
