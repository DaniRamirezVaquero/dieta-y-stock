import { Card } from '@/components/ui/card'
import { menuPreview, type PreviewDay, type PreviewMeal, type PreviewWeek } from '@/lib/dietMenuPreview'
import type { Catalog, ImportDraft } from '@/lib/dietImport'
import { MEAL_LABEL, WEEKDAY_LABEL } from '@/lib/dietLabels'
import { Fold } from './Fold'

export const MENU_PREVIEW_ID = 'diet-menu-preview'

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

function MealRow({ meal }: { meal: PreviewMeal }) {
  return (
    <div className="flex flex-col gap-1 py-1.5">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-label">{MEAL_LABEL[meal.meal]}</span>
        {meal.daily && <span className="text-label font-normal text-muted-foreground">todos los días</span>}
      </p>
      {meal.free || meal.options.length === 0 ? (
        <p className="text-body text-muted-foreground">Comida libre</p>
      ) : (
        <ol className="flex flex-col gap-1.5">
          {meal.options.map((option, index) => (
            <li key={option.key} className="flex gap-2 break-words">
              <span className="mt-0.5 min-w-4 text-label text-muted-foreground tabular-nums">{index + 1}</span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-body">{option.name || option.detail}</span>
                {option.name !== '' && option.detail !== '' && <span className="text-label font-normal text-muted-foreground">{option.detail}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function DayFold({ day }: { day: PreviewDay }) {
  return (
    <Fold title={WEEKDAY_LABEL[day.weekday]} titleClass="text-body font-[650]" className="border-t border-border first:border-t-0">
      {day.meals.map((meal) => (
        <MealRow key={meal.meal} meal={meal} />
      ))}
    </Fold>
  )
}

function WeekFold({ week, showWeek }: { week: PreviewWeek; showWeek: boolean }) {
  const days = week.days.map((day) => <DayFold key={day.weekday} day={day} />)
  // Con una sola semana no hay nivel de semana: los días van directos.
  if (!showWeek) return <>{days}</>
  return (
    <Fold title={`Semana ${week.week}`} titleClass="text-body font-[650]" defaultOpen={week.week === 1} className="border-t border-border first:border-t-0">
      {days}
    </Fold>
  )
}

// Vista previa plegable y de solo lectura de lo que se ha entendido del menú: semana → día → comida → opciones.
export function MenuPreview({ draft, catalog }: { draft: ImportDraft; catalog: Catalog }) {
  const preview = menuPreview(draft, catalog)
  if (preview.optionCount === 0 && preview.weeks.every((week) => week.days.length === 0)) return null
  const summary = [
    plural(draft.rotationWeeks, 'semana', 'semanas'),
    plural(preview.mealsPerDay, 'comida al día', 'comidas al día'),
    plural(preview.optionCount, 'opción', 'opciones'),
  ].join(' · ')
  return (
    <Card id={MENU_PREVIEW_ID} tabIndex={-1} className="gap-1 outline-none">
      <Fold title="Ver el menú" summary={summary}>
        <p className="text-label font-normal text-muted-foreground">
          Así lo ha entendido la importación. Si algo no cuadra, vuelve a pegar antes de guardar. Después solo se editan los platos y se cambia un alimento desde Compra.
        </p>
        {preview.weeks.map((week) => (
          <WeekFold key={week.week} week={week} showWeek={draft.rotationWeeks > 1} />
        ))}
      </Fold>
    </Card>
  )
}
