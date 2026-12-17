import { CalendarOff, Plane, Shuffle, Utensils, type LucideIcon } from 'lucide-react'
import { WEEKDAY_SHORT } from '@/lib/dietLabels'
import { todayISO } from '@/lib/dates'
import { dayLabel, dayMarks, marksText } from '@/lib/planWeekStatus'
import type { PlanDay } from '@/lib/planResolve'
import { cn } from '@/lib/utils'

type DayStripProps = {
  days: PlanDay[]
  selected: string
  onSelect: (date: string) => void
  people?: Array<{ userId: string; name: string }>
}

// Siete botones de al menos 44 px (también a 360 px); el elegido usa el mismo estilo que el control segmentado
// y va en negrita. Hoy lleva un punto bajo el número y aria-current.
export function DayStrip({ days, selected, onSelect, people = [] }: DayStripProps) {
  const today = todayISO()
  return (
    <div role="group" aria-label="Día de la semana" className="flex gap-0.5 rounded-control bg-secondary p-0.5 dark:bg-card">
      {days.map((day) => {
        const isSelected = day.date === selected
        const marks = dayMarks(day, people)
        const icons: LucideIcon[] = [
          ...(marks.away.length > 0 ? [Plane] : []),
          ...(marks.free ? [Utensils] : []),
          ...(marks.noDiet ? [CalendarOff] : []),
          ...(marks.changed ? [Shuffle] : []),
        ]
        return (
          <button
            key={day.date}
            type="button"
            aria-pressed={isSelected}
            aria-current={day.date === today ? 'date' : undefined}
            title={marksText(marks).join(', ') || undefined}
            onClick={() => onSelect(day.date)}
            className={cn(
              'relative flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center rounded-inner text-muted-foreground transition-[background-color,box-shadow] duration-200 ease-standard focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring motion-reduce:transition-none',
              isSelected && 'bg-card text-foreground shadow-elegido dark:bg-secondary',
            )}
          >
            <span aria-hidden className="text-label">
              {WEEKDAY_SHORT[day.weekday]}
            </span>
            <span aria-hidden className={cn('text-body tabular-nums', isSelected ? 'font-bold' : 'font-[650]')}>
              {Number(day.date.slice(8))}
            </span>
            {day.date === today && <span aria-hidden className="absolute bottom-0.5 size-1 rounded-full bg-primary" />}
            {icons.length > 0 && (
              <span aria-hidden className="absolute top-0.5 right-0.5 flex gap-px text-muted-foreground">
                {icons.map((Icon, index) => (
                  <Icon key={index} className="size-2.5" strokeWidth={2.2} />
                ))}
              </span>
            )}
            <span className="sr-only">{dayLabel(day, people)}</span>
          </button>
        )
      })}
    </div>
  )
}
