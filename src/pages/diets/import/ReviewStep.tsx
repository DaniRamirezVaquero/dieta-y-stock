import { ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BackButton } from '@/components/BackLink'
import { Field } from '@/components/Field'
import { NativeSelect } from '@/components/NativeSelect'
import { PageHeader } from '@/components/PageHeader'
import { Segmented } from '@/components/Segmented'
import { StickySaveBar } from '@/components/StickySaveBar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { alternativeLines } from '@/lib/dietAlternatives'
import { allFoods, type Catalog, type ImportDraft, type NewDish, type SlotDraft } from '@/lib/dietImport'
import { MEAL_LABEL, MEAL_ORDER, ROTATION_WEEKS, type MealType } from '@/lib/dietLabels'
import { finalReplacementDishId, importDishes, undoOtherDish } from '@/lib/dietMissingDishes'
import { dishReviewReason, findProblems, isDishInUse, pendingCount } from '@/lib/dietProblems'
import { type ImportField } from '@/lib/dietPayload'
import type { FailureDetail } from '@/lib/result'
import { DrinkReview } from './DrinkReview'
import { GroupedReview } from './GroupedReview'
import { NewFoodsSection } from './NewFoodsSection'
import { NewUnitsReview } from './NewUnitsReview'
import { ProblemsPanel } from './ProblemsPanel'
import { RepeatGapsReview } from './RepeatGapsReview'
import { CARD_BUTTON_CLASS, ROW_ACTION_CLASS } from './rowStyles'
import type { FoodDataCardState } from './useFoodDataCard'

const SUMMARY_MAIN_COUNT = 2
const MEAL_OPTIONS = MEAL_ORDER.map((meal) => ({ value: meal, label: MEAL_LABEL[meal] }))
// Solo el número: cuatro opciones con «semanas» no caben a 390 px.
const WEEK_OPTIONS = ROTATION_WEEKS.map((week) => ({ value: String(week), label: String(week) }))

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

type ReviewStepProps = {
  draft: ImportDraft
  catalog: Catalog
  onChange: (draft: ImportDraft) => void
  onEditDish: (id: string) => void
  onEditFood: (id: string) => void
  onBack: () => void
  onSave: () => void
  saving: boolean
  error: FailureDetail | null
  errorId: string
  // Aviso encima de todo (catálogo vacío).
  notice?: ReactNode
  // Fila (plato o alimento) que se estaba editando: al volver se hace scroll a ella y se enfoca.
  focusId?: string | null
  // «Completar los datos» (vive en la página para que su trabajo sobreviva a abrir un editor).
  foodData: FoodDataCardState
}

// 'Pollo · Arroz · 4 más': principales primero; sin principales, los dos primeros.
function summarize(dish: NewDish, foodName: (id: string) => string): string {
  const { ingredients } = dish.draft
  const mains = ingredients.filter((item) => item.role === 'main_protein' || item.role === 'main_carb')
  const shown = mains.length > 0 ? mains : ingredients.slice(0, SUMMARY_MAIN_COUNT)
  const parts = shown.map((item) => {
    const name = foodName(item.foodId) || dish.sources[item.key]?.food || '?'
    const isShared = mains.filter((main) => main.role === item.role).length > 1
    return isShared ? `${name} ${item.share} %` : name
  })
  const rest = ingredients.length - shown.length
  if (rest > 0) parts.push(`${rest} más`)
  return parts.join(' · ')
}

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

export function ReviewStep({
  draft,
  catalog,
  onChange,
  onEditDish,
  onEditFood,
  onBack,
  onSave,
  saving,
  error,
  errorId,
  notice,
  focusId = null,
  foodData,
}: ReviewStepProps) {
  // Fila a la que llevar el foco tras pintar: la que se acaba de editar o la que cambió con «Usar»/«Deshacer».
  const pendingFocus = useRef<string | null>(focusId)
  const [announcement, setAnnouncement] = useState('')
  useEffect(() => {
    const id = pendingFocus.current
    if (id === null) return
    pendingFocus.current = null
    const row = [...document.querySelectorAll<HTMLElement>('[data-review-id]')].find((candidate) => candidate.dataset.reviewId === id)
    row?.scrollIntoView({ block: 'center' })
    row?.focus({ preventScroll: true })
  })
  const focusRow = (id: string, message?: string) => {
    pendingFocus.current = id
    if (message) setAnnouncement(message)
  }
  const foods = allFoods(draft, catalog)
  const foodName = (id: string) => foods.find((food) => food.id === id)?.name ?? ''
  const problems = findProblems(draft, catalog)
  const listedDishes = importDishes(draft)
  const usedDishes = listedDishes.filter((dish) => dish.replacement === null)
  const replacedDishes = listedDishes.filter((dish) => dish.replacement !== null)
  const dishName = (id: string) =>
    catalog.dishes.find((dish) => dish.id === id)?.name ?? draft.newDishes.find((dish) => dish.draft.id === id)?.draft.name ?? ''
  const pending = pendingCount(draft, catalog)
  // Solo los que algún elemento sigue usando: al deshacer un cambio el plato deja de salir aquí.
  const reused = catalog.dishes.filter((dish) => draft.reusedDishIds.includes(dish.id) && isDishInUse(draft, dish.id))
  const meals = MEAL_ORDER.filter((meal) => draft.slots.some((slot) => slot.meal === meal))
  const alternatives = alternativeLines(draft, catalog)
  const errorFor = (field: ImportField) => (error?.field === field ? errorId : undefined)

  return (
    <>
      <BackButton onClick={onBack} label="Volver a pegar" />
      <PageHeader title="Revisa la dieta" focusOnMount subtitle={plural(draft.rotationWeeks, 'semana', 'semanas')} />
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <div className="flex flex-col gap-4">
        {notice}
        {problems.length > 0 && (
          <ProblemsPanel problems={problems} draft={draft} catalog={catalog} onChange={onChange} showNotice={catalog.foods.length > 0} />
        )}

        <Card>
          <CardTitle>Vigencia</CardTitle>
          <Field
            label="Nombre"
            maxLength={80}
            autoComplete="off"
            errorId={errorFor('name')}
            value={draft.name}
            onChange={(event) => onChange({ ...draft, name: event.target.value })}
          />
          <Field
            label="Empieza el"
            type="date"
            errorId={errorFor('startsOn')}
            value={draft.startsOn}
            onChange={(event) => onChange({ ...draft, startsOn: event.target.value })}
          />
          <NativeSelect
            label="Primera comida"
            hint="Las comidas de antes siguen con la dieta anterior."
            value={draft.firstMeal}
            options={MEAL_OPTIONS}
            onChange={(firstMeal) => onChange({ ...draft, firstMeal })}
          />
          <Segmented
            label="Semanas"
            showLabel
            inPanel
            options={WEEK_OPTIONS}
            value={String(draft.rotationWeeks)}
            onChange={(weeks) => onChange({ ...draft, rotationWeeks: ROTATION_WEEKS.find((week) => String(week) === weeks) ?? draft.rotationWeeks })}
          />
        </Card>

        {usedDishes.length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className="text-section">Platos nuevos ({usedDishes.length})</h2>
            {usedDishes.map((dish) => {
              const reason = dishReviewReason(dish)
              return (
                <Card key={dish.draft.id} className="p-0">
                  <button type="button" data-review-id={dish.draft.id} className={CARD_BUTTON_CLASS} onClick={() => onEditDish(dish.draft.id)}>
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="text-section">{dish.draft.name}</span>
                      <span className="text-label text-muted-foreground">{summarize(dish, foodName)}</span>
                      {(dish.draft.batchFriendly || reason) && (
                        <span className="flex flex-wrap gap-2">
                          {dish.draft.batchFriendly && <Badge>Tanda</Badge>}
                          {reason && <Badge variant="warning">{reason}</Badge>}
                        </span>
                      )}
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
                  </button>
                </Card>
              )
            })}
          </section>
        )}

        {replacedDishes.length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className="text-section">Cambiados por otro ({replacedDishes.length})</h2>
            {replacedDishes.map((dish) => (
              <Card key={dish.draft.id} className="gap-0 p-0">
                <button type="button" data-review-id={dish.draft.id} className={CARD_BUTTON_CLASS} onClick={() => onEditDish(dish.draft.id)}>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="text-section line-clamp-2">{dish.draft.name}</span>
                    <span className="text-label line-clamp-2 text-muted-foreground">Usa: {dishName(finalReplacementDishId(draft.newDishes, dish) ?? '')}</span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
                </button>
                <div className="px-3.5 pb-3.5">
                  <Button
                    type="button"
                    variant="outline"
                    className={ROW_ACTION_CLASS}
                    aria-label={`Deshacer el cambio de ${dish.draft.name}`}
                    onClick={() => {
                      focusRow(dish.draft.id, 'Cambio deshecho.')
                      onChange(undoOtherDish(draft, dish.draft.id))
                    }}
                  >
                    Deshacer
                  </Button>
                </div>
              </Card>
            ))}
          </section>
        )}

        <NewFoodsSection draft={draft} catalog={catalog} onEditFood={onEditFood} onChange={onChange} onFocusRow={focusRow} foodData={foodData} />

        <NewUnitsReview draft={draft} catalog={catalog} onChange={onChange} errorId={errorFor('newUnits')} />

        {reused.length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className="text-section">De tu biblioteca ({reused.length})</h2>
            <Card className="gap-1 p-3.5">
              <p className="text-body">Se usan tal cual:</p>
              <p className="text-label text-muted-foreground">{reused.map((dish) => dish.name).join(' · ')}</p>
            </Card>
          </section>
        )}

        <RepeatGapsReview draft={draft} onChange={onChange} />

        <section className="flex flex-col gap-2">
          <h2 className="text-section">Comidas</h2>
          <Card className="gap-1.5 p-3.5">
            {meals.map((meal) => (
              <p key={meal} className="text-body tabular-nums">
                {mealLine(meal, draft.slots)}
              </p>
            ))}
          </Card>
        </section>

        {alternatives.length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className="text-section">Lo que lleva «o» ({alternatives.length})</h2>
            <Card className="gap-1.5 p-3.5">
              <p className="text-label text-muted-foreground">Al guardar eliges cuál coméis.</p>
              <ul className="flex flex-col gap-1.5">
                {alternatives.map((line) => (
                  <li key={`${line.context}|${line.text}`} className="flex flex-col break-words">
                    <span className="text-label font-normal text-muted-foreground">{line.context}</span>
                    <span className="text-body tabular-nums">{line.text}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        )}

        <GroupedReview grouped={draft.grouped ?? []} />

        <DrinkReview draft={draft} catalog={catalog} />

        <StickySaveBar>
          {error && (
            <p id={errorId} role="alert" className="px-1 text-body text-destructive">
              {error.message}
            </p>
          )}
          <Button type="button" disabled={saving} onClick={onSave}>
            {saving ? 'Guardando…' : pending > 0 ? `Guardar dieta (faltan ${pending})` : 'Guardar dieta'}
          </Button>
        </StickySaveBar>
      </div>
    </>
  )
}
