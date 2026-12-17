import { Copy, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { ImportDraft } from '@/lib/dietImport'
import { WEEKDAY_LABEL, type RotationWeek, type Weekday } from '@/lib/dietLabels'
import { copyDraftDays, dailyMeals, listed, mealList, weekGaps, type GapDay, type WeekGap } from '@/lib/dietRepeats'

const dayName = (weekday: Weekday) => WEEKDAY_LABEL[weekday].toLowerCase()
const weekdaysOf = (days: GapDay[]) => [...new Set(days.map((day) => day.weekday))]

// «sábado ni domingo» si a esos días les falta todo lo que va por días; si no, qué comida falta cada día.
function missingText(days: GapDay[], daily: number): string {
  const byDay = weekdaysOf(days).map((weekday) => ({
    weekday,
    meals: days.filter((day) => day.weekday === weekday).flatMap((day) => day.meals),
  }))
  if (daily > 1 && byDay.every((day) => day.meals.length === daily)) {
    return listed(byDay.map((day) => dayName(day.weekday)), 'ni')
  }
  return listed(byDay.map((day) => `${mealList(day.meals, 'ni')} el ${dayName(day.weekday)}`), 'ni')
}

function copiedText(days: GapDay[], fromWeek: RotationWeek, toWeek: RotationWeek): string {
  const names = weekdaysOf(days).map(dayName)
  const what = names.length === 1 ? `Copiado el ${names[0]}` : `Copiados ${listed(names, 'y')}`
  return `${what} de la semana ${fromWeek} a la semana ${toWeek}.`
}

// Una semana a la que le faltan los siete días no «no trae» nada: viene sin rellenar.
const isEmptyWeek = (days: GapDay[], daily: number) =>
  weekdaysOf(days).length === 7 && weekdaysOf(days).every((weekday) => {
    const meals = days.filter((day) => day.weekday === weekday).flatMap((day) => day.meals)
    return meals.length === daily
  })

type RepeatGapsReviewProps = { draft: ImportDraft; onChange: (draft: ImportDraft) => void }

// Una semana con menos días que otra: puede que la dieta dijera que se repiten.
export function RepeatGapsReview({ draft, onChange }: RepeatGapsReviewProps) {
  const [message, setMessage] = useState('')
  // El borrador de antes de la última copia y el que salió de ella: solo se deshace mientras nada más lo haya cambiado.
  const [last, setLast] = useState<{ before: ImportDraft; after: ImportDraft } | null>(null)
  // El botón desaparece al copiar: el foco pasa al aviso de «hecho».
  const done = useRef<HTMLParagraphElement>(null)
  const focusDone = useRef(false)
  useEffect(() => {
    if (!focusDone.current) return
    focusDone.current = false
    done.current?.focus()
  })
  const gaps = weekGaps(draft.slots, draft.rotationWeeks)
  const daily = dailyMeals(draft.slots).length

  const copy = (gap: WeekGap, fromWeek: RotationWeek) => {
    const days = gap.days.filter((day) => day.fromWeek === fromWeek)
    const copies = days.flatMap((day) =>
      day.meals.map((meal) => ({ meal, fromWeek, toWeek: gap.week, weekday: day.weekday })),
    )
    const after = copyDraftDays(draft, copies)
    focusDone.current = true
    setMessage(copiedText(days, fromWeek, gap.week))
    setLast({ before: draft, after })
    onChange(after)
  }

  const undo = () => {
    if (!last) return
    focusDone.current = true
    setMessage('Copia deshecha.')
    onChange(last.before)
    setLast(null)
  }

  return (
    <>
      {gaps.map((gap) => (
        <div key={gap.week} className="flex flex-col gap-2.5 rounded-card bg-warning-soft px-3 py-[11px] text-warning-foreground">
          <p className="flex items-start gap-2.5 text-[13.5px]">
            <TriangleAlert className="size-5 shrink-0" strokeWidth={1.9} aria-hidden />
            <strong className="font-semibold tabular-nums">
              {isEmptyWeek(gap.days, daily)
                ? `La semana ${gap.week} viene vacía.`
                : `La semana ${gap.week} no trae ${missingText(gap.days, daily)}.`}
            </strong>
          </p>
          <div className="flex flex-wrap gap-2">
            {[...new Set(gap.days.map((day) => day.fromWeek))].map((fromWeek) => (
              <Button
                key={fromWeek}
                type="button"
                variant="outline"
                className="text-foreground tabular-nums"
                aria-label={`Copiar de la semana ${fromWeek} a la semana ${gap.week}`}
                onClick={() => copy(gap, fromWeek)}
              >
                <Copy aria-hidden />
                Copiar de la semana {fromWeek}
              </Button>
            ))}
          </div>
        </div>
      ))}
      {message && (
        <div className="flex flex-wrap items-center gap-x-2">
          <p ref={done} tabIndex={-1} className="text-body text-muted-foreground tabular-nums outline-none">
            {message}
          </p>
          {last && draft === last.after && (
            <Button type="button" variant="ghost" className="h-11 px-2 text-primary hover:text-primary" onClick={undo}>
              Deshacer
            </Button>
          )}
        </div>
      )}
    </>
  )
}
