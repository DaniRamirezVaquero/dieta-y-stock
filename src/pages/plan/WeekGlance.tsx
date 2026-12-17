import { CalendarOff, Plane, Utensils } from 'lucide-react'
import { MEAL_LABEL, WEEKDAY_SHORT } from '@/lib/dietLabels'
import { formatDayLong, todayISO } from '@/lib/dates'
import type { PlanDay, PlannedMeal } from '@/lib/planResolve'
import { dayMarks, marksText } from '@/lib/planWeekStatus'
import { cn } from '@/lib/utils'

type Person = { userId: string; name: string }
type WeekGlanceProps = { days: PlanDay[]; selected: string; people: Person[]; onSelect: (date: string) => void }

const MEALS = ['lunch', 'dinner'] as const

// Lo que dice una comida en el resumen: la opción, «Comida libre» o nada si ese día no hay; y quién está fuera.
function cellOf(meal: PlannedMeal | undefined, people: Person[]): { text: string; aside: string | null; free: boolean } {
  if (!meal) return { text: '—', aside: null, free: false }
  const away = people.filter((person) => meal.awayUserIds.includes(person.userId)).map((person) => person.name)
  const aside = away.length === 0 ? null : away.length === people.length && people.length > 1 ? 'Todos fuera' : `${away.join(' y ')} fuera`
  return { text: meal.slot.isFree || !meal.option ? 'Comida libre' : meal.option.name, aside, free: meal.slot.isFree }
}

// La semana de un vistazo: una fila por día con su almuerzo y su cena. Es un resumen: tocar una fila lleva a ese día,
// donde se elige.
export function WeekGlance({ days, selected, people, onSelect }: WeekGlanceProps) {
  const today = todayISO()
  return (
    <section aria-labelledby="week-glance-title" className="flex flex-col gap-1">
      <h2 id="week-glance-title" className="sr-only">
        La semana de un vistazo
      </h2>
      <ul className="flex flex-col rounded-card bg-card p-1 shadow-recipiente dark:ring-1 dark:ring-border">
        {days.map((day) => {
          const cells = MEALS.map((meal) => ({ meal, ...cellOf(day.meals.find((item) => item.meal === meal), people) }))
          const marks = dayMarks(day, people)
          const extra = marksText(marks)
          return (
            <li key={day.date}>
              <button
                type="button"
                aria-current={day.date === selected ? 'true' : undefined}
                aria-label={`Ver ${formatDayLong(day.date).toLowerCase()}: ${cells.map((cell) => `${MEAL_LABEL[cell.meal].toLowerCase()} ${cell.text}${cell.aside ? `, ${cell.aside}` : ''}`).join('; ')}`}
                title={extra.join(', ') || undefined}
                onClick={() => onSelect(day.date)}
                className={cn(
                  'grid min-h-11 w-full grid-cols-[2.75rem_1fr_1fr] items-center gap-2 rounded-inner px-2 py-1.5 text-left text-label focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring',
                  day.date === selected ? 'bg-secondary dark:bg-secondary' : 'active:bg-secondary/60',
                )}
              >
                <span aria-hidden className="flex flex-col leading-tight">
                  <span className={cn('text-muted-foreground', day.date === today && 'font-bold text-primary')}>{WEEKDAY_SHORT[day.weekday]}</span>
                  <span className="text-body font-[650] tabular-nums">{Number(day.date.slice(8))}</span>
                </span>
                {day.meals.length === 0 ? (
                  <span aria-hidden className="col-span-2 flex items-center gap-1.5 text-muted-foreground">
                    <CalendarOff className="size-3.5 shrink-0" strokeWidth={2} />
                    Sin dieta
                  </span>
                ) : (
                  cells.map((cell) => (
                    <span aria-hidden key={cell.meal} className="flex min-w-0 flex-col">
                      <span className="truncate text-muted-foreground">{MEAL_LABEL[cell.meal]}</span>
                      <span className={cn('flex items-center gap-1 text-body leading-tight font-[650]', cell.free && 'text-muted-foreground')}>
                        {cell.free && <Utensils className="size-3.5 shrink-0" strokeWidth={2} />}
                        <span className="line-clamp-2 break-words">{cell.text}</span>
                      </span>
                      {cell.aside && (
                        <span className="flex items-center gap-1 text-muted-foreground">
                          <Plane className="size-3 shrink-0" strokeWidth={2} />
                          {cell.aside}
                        </span>
                      )}
                    </span>
                  ))
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
