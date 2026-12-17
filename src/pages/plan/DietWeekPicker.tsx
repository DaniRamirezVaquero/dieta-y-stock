import { useRef } from 'react'
import { NativeSelect } from '@/components/NativeSelect'
import { Button } from '@/components/ui/button'
import { formatDayInline } from '@/lib/dates'
import { ROTATION_WEEKS, type RotationWeek } from '@/lib/dietLabels'
import { eligibleDiets } from '@/lib/dietWeekImpact'
import { rotationWeekOn, weekShiftAt, type DietSummary } from '@/lib/diets'
import { useOnOpenedByPerson } from '@/lib/useOnOpenedByPerson'

type DietWeekPickerProps = {
  // Si el plegable que lo contiene está abierto: al abrirlo la persona, el foco va al selector.
  open: boolean
  monday: string
  // Las dietas de la semana visible.
  diets: DietSummary[]
  // Ids de las dietas con elecciones o tandas guardadas esta semana (se avisa antes de cambiarla).
  dietsWithRecords?: string[]
  busy: boolean
  message: string | null
  error: string | null
  // week null = volver al orden normal (quitar el cambio de este lunes).
  onChange: (diet: DietSummary, week: RotationWeek | null) => void
}

export function DietWeekPicker({
  open,
  monday,
  diets,
  dietsWithRecords = [],
  busy,
  message,
  error,
  onChange,
}: DietWeekPickerProps) {
  const panel = useRef<HTMLDivElement>(null)
  const focusSelect = (dietId?: string) =>
    panel.current?.querySelector<HTMLSelectElement>(dietId ? `[data-diet-id="${dietId}"] select` : 'select')?.focus()

  useOnOpenedByPerson(open, () => focusSelect())

  const eligible = eligibleDiets(diets, monday)
  if (eligible.length === 0) return null

  const choose = (diet: DietSummary, shown: RotationWeek, value: string) => {
    if (busy) return
    const week = ROTATION_WEEKS.find((candidate) => String(candidate) === value)
    if (!week || week === shown) return
    // Elegir la semana que tocaría sin el cambio de este lunes es quitarlo, no guardar uno que no hace nada.
    const natural = rotationWeekOn({ ...diet, weekShifts: diet.weekShifts.filter((s) => s.fromMonday !== monday) }, monday)
    onChange(diet, week === natural ? null : week)
  }

  return (
    <div ref={panel} className="flex flex-col gap-3 pt-1">
      {eligible.map((diet) => {
        const shown = rotationWeekOn(diet, monday)
        return (
          <div key={diet.id} data-diet-id={diet.id} className="flex flex-col gap-2">
            <NativeSelect
              label={eligible.length > 1 ? `Semana de «${diet.name}»` : 'Semana de la dieta'}
              value={String(shown)}
              ariaDisabled={busy}
              onChange={(value) => choose(diet, shown, value)}
              options={ROTATION_WEEKS.slice(0, diet.rotationWeeks).map((week) => ({
                value: String(week),
                label: `Semana ${week}`,
              }))}
              hint={
                weekShiftAt(diet, monday)
                  ? `Cambiada desde el ${formatDayInline(monday)}.`
                  : 'Las semanas siguientes siguen el orden desde aquí.'
              }
            />
            {dietsWithRecords.includes(diet.id) && (
              <p className="text-body">
                Las elecciones y tandas de esta semana son de la semana {shown}: si la cambias, dejarán de verse.
                «Volver al orden normal» las recupera.
              </p>
            )}
            {weekShiftAt(diet, monday) && (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={busy}
                onClick={() => {
                  focusSelect(diet.id)
                  onChange(diet, null)
                }}
              >
                Volver al orden normal
              </Button>
            )}
          </div>
        )
      })}
      <p role="alert" className="text-body text-destructive empty:hidden">
        {error}
      </p>
      <p role="status" className="text-body text-muted-foreground tabular-nums empty:hidden">
        {message}
      </p>
    </div>
  )
}
