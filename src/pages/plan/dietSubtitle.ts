import type { PlanWeek } from '@/lib/planWeek'
import { dietVigencia } from '@/lib/planWeekStatus'

// «Dieta A · semana 1 de 2» (+ «acaba el …» si acaba esa semana); con dos dietas en la semana, una detrás de otra.
export function dietSubtitle(week: PlanWeek): string | null {
  const names = week.diets.map((diet, index) => dietVigencia(diet, week.monday, week.diets[index + 1]?.startsOn ?? week.nextDietStart))
  return names.length > 0 ? names.join(' → ') : null
}
