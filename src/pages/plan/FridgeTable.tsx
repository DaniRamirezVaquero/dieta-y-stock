import { isoWeekday, todayISO } from '@/lib/dates'
import { MEAL_LABEL, WEEKDAY_SHORT } from '@/lib/dietLabels'
import type { FridgeDay, FridgeMeal } from '@/lib/fridgeSheet'
import { cn } from '@/lib/utils'

function Dish({ meal }: { meal: FridgeMeal | null }) {
  if (!meal) return <span className="text-muted-foreground">—</span>
  if (!meal.free) return meal.text
  return (
    <span className="font-semibold text-muted-foreground">
      <span aria-hidden className="mr-1.5 mb-0.5 inline-block size-1.5 rounded-full bg-muted-foreground" />
      {meal.text}
    </span>
  )
}

// La semana en la pantalla del móvil; la hoja que se imprime es FridgePaper.
export function FridgeTable({ days }: { days: FridgeDay[] }) {
  const today = todayISO()
  return (
    <div className="rounded-card bg-card px-3.5 py-1.5 shadow-recipiente dark:ring-1 dark:ring-border">
      <table className="w-full table-fixed border-collapse text-left">
        <thead>
          <tr className="border-b text-xs text-muted-foreground">
            <th className="w-[54px] pt-2 pb-1.5">
              <span className="sr-only">Día</span>
            </th>
            <th scope="col" className="pt-2 pb-1.5 pl-2.5 font-[650]">{MEAL_LABEL.lunch}</th>
            <th scope="col" className="pt-2 pb-1.5 pl-2.5 font-[650]">{MEAL_LABEL.dinner}</th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr key={day.date} aria-current={day.date === today ? 'date' : undefined} className="border-b align-top last:border-b-0">
              <th scope="row" className={cn('py-2.5 text-sm leading-tight font-bold', day.date === today && 'text-primary')}>
                {WEEKDAY_SHORT[isoWeekday(day.date)]}
                <span className="block text-xs font-semibold text-muted-foreground tabular-nums">{Number(day.date.slice(8))}</span>
                {/* El mismo punto que en la tira de días de «Plan»: hoy no se distingue solo por el color. */}
                {day.date === today && (
                  <>
                    <span aria-hidden className="mt-1 block size-1.5 rounded-full bg-primary" />
                    <span className="sr-only">, hoy</span>
                  </>
                )}
              </th>
              <td className="py-2.5 pl-2.5 text-sm leading-tight font-[650] break-words">
                <Dish meal={day.lunch} />
              </td>
              <td className="py-2.5 pl-2.5 text-sm leading-tight font-[650] break-words">
                <Dish meal={day.dinner} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
