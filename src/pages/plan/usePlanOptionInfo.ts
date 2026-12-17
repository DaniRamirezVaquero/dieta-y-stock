import { useEffect, useMemo, useState } from 'react'
import { todayISO } from '@/lib/dates'
import type { DietOption } from '@/lib/diets'
import { dayOptionInfo, weekAnomalies, type MealAnomaly, type OptionInfo } from '@/lib/planOptionInfo'
import type { PlanWeek } from '@/lib/planWeek'
import { fetchDayData, type DayData } from '@/lib/today'

// Lo que hace falta para calcular las cantidades y el stock de las opciones: se carga una vez por semana y se
// recalcula con los registros de Plan (que pueden ir por delante de la base de datos mientras se guarda).
// Si falla la carga, Plan sigue sin esos datos.
export function usePlanOptionInfo(householdId: string | undefined, week: PlanWeek | null, date: string, reloads: number) {
  const [base, setBase] = useState<{ monday: string; data: DayData } | null>(null)
  const monday = week?.monday

  useEffect(() => {
    if (!householdId || !monday) return
    let ignore = false
    Promise.resolve()
      .then(() => fetchDayData(householdId, monday))
      .then(({ data }) => {
        if (!ignore && data) setBase({ monday, data })
      })
      .catch(() => undefined)
    return () => {
      ignore = true
    }
  }, [householdId, monday, reloads])

  return useMemo((): { info: Map<string, OptionInfo>; anomalies: MealAnomaly[] } => {
    const none = { info: new Map<string, OptionInfo>(), anomalies: [] }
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
      return { info: dayOptionInfo(data, date, meals, today), anomalies: weekAnomalies(data, week.days, today) }
    } catch {
      return none
    }
  }, [week, base, date])
}
