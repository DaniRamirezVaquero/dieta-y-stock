import { Card } from '@/components/ui/card'
import { alternativeLines } from '@/lib/dietAlternatives'
import type { Catalog, ImportDraft, SlotDraft } from '@/lib/dietImport'
import { MEAL_LABEL, MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import { isDishInUse } from '@/lib/dietProblems'
import { DrinkReview } from './DrinkReview'
import { Fold } from './Fold'
import { GroupedReview } from './GroupedReview'
import { InfoBlock } from './InfoBlock'

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

function mealLine(meal: MealType, slots: SlotDraft[]): string {
  const forMeal = slots.filter((slot) => slot.meal === meal)
  const daily = forMeal.filter((slot) => slot.week === null)
  const byDay = forMeal.filter((slot) => slot.week !== null)
  const parts: string[] = []
  for (const slot of daily) {
    parts.push(slot.isFree ? 'libre todos los días' : `${plural(slot.options.length, 'opción', 'opciones')}, todos los días`)
  }
  const free = byDay.filter((slot) => slot.isFree).length
  if (byDay.length > 0) parts.push(plural(byDay.length, 'día', 'días'))
  if (free > 0) parts.push(plural(free, 'libre', 'libres'))
  return `${MEAL_LABEL[meal]} · ${parts.join(' · ')}`
}

// Lo informativo de la revisión, junto y plegado: no hay nada que decidir aquí, pero sí que ver dónde se cambia cada cosa.
export function ReviewOverview({ draft, catalog }: { draft: ImportDraft; catalog: Catalog }) {
  const meals = MEAL_ORDER.filter((meal) => draft.slots.some((slot) => slot.meal === meal))
  const alternatives = alternativeLines(draft, catalog)
  // Solo los que algún elemento sigue usando: al deshacer un cambio el plato deja de salir aquí.
  const reused = catalog.dishes.filter((dish) => draft.reusedDishIds.includes(dish.id) && isDishInUse(draft, dish.id))
  const grouped = draft.grouped ?? []
  const hasDrink = draft.breakfastDrink !== null && draft.slots.some((slot) => slot.meal === 'breakfast' && !slot.isFree)

  const summary = [
    grouped.length > 0 && 'genéricos',
    alternatives.length > 0 && 'lo que lleva «o»',
    hasDrink && 'la bebida',
    reused.length > 0 && plural(reused.length, 'plato de tu biblioteca', 'platos de tu biblioteca'),
    meals.length > 0 && 'las comidas',
  ].filter((part): part is string => part !== false)
  if (summary.length === 0) return null
  const first = summary[0]
  const line = summary.length === 1 ? first : `${summary.slice(0, -1).join(', ')} y ${summary[summary.length - 1]}`

  return (
    <Card className="gap-1">
      <Fold title="Así queda" summary={`${line[0].toUpperCase()}${line.slice(1)}`}>
        <GroupedReview grouped={grouped} />
        {alternatives.length > 0 && (
          <InfoBlock title={`Lo que lleva «o» (${alternatives.length})`} where="Al guardar eliges cuál coméis, en «Elige tus opciones». Después se cambia en «Plan».">
            <ul className="flex flex-col gap-1.5">
              {alternatives.map((item) => (
                <li key={`${item.context}|${item.text}`} className="flex flex-col break-words">
                  <span className="text-label font-normal text-muted-foreground">{item.context}</span>
                  <span className="text-body tabular-nums">{item.text}</span>
                </li>
              ))}
            </ul>
          </InfoBlock>
        )}
        <DrinkReview draft={draft} catalog={catalog} />
        {reused.length > 0 && (
          <InfoBlock title={`De tu biblioteca (${reused.length})`} where="Se usan tal cual. Se editan en Más › Platos.">
            <p className="text-body break-words">{reused.map((dish) => dish.name).join(' · ')}</p>
          </InfoBlock>
        )}
        {meals.length > 0 && (
          <InfoBlock title="Comidas" where="Lo que lleva cada día se corrige después en la ficha de la dieta.">
            <div className="flex flex-col gap-1">
              {meals.map((meal) => (
                <p key={meal} className="text-body tabular-nums">
                  {mealLine(meal, draft.slots)}
                </p>
              ))}
            </div>
          </InfoBlock>
        )}
      </Fold>
    </Card>
  )
}
