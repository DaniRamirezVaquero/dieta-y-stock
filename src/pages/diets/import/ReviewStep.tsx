import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ConfirmBack } from './ConfirmBack'
import { Field } from '@/components/Field'
import { NativeSelect } from '@/components/NativeSelect'
import { PageHeader } from '@/components/PageHeader'
import { Segmented } from '@/components/Segmented'
import { StickySaveBar } from '@/components/StickySaveBar'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { type Catalog, type ImportDraft } from '@/lib/dietImport'
import { DIET_NAME_MAX, droppedWeeksWarning, hiddenChoicesWarning, validityLine, withProposedName } from '@/lib/dietImportValidity'
import { MEAL_LABEL, MEAL_ORDER, ROTATION_WEEKS } from '@/lib/dietLabels'
import { findProblems } from '@/lib/dietProblems'
import { type ImportField } from '@/lib/dietPayload'
import { pendingItems, pendingTotal } from '@/lib/dietReviewSummary'
import type { DietSummary } from '@/lib/diets'
import { startDateError } from '@/lib/dietValidity'
import type { FailureDetail } from '@/lib/result'
import { EquivalentsReview } from './EquivalentsReview'
import { MenuPreview } from './MenuPreview'
import { NEW_DISHES_SECTION_ID, NewDishesSection } from './NewDishesSection'
import { NEW_FOODS_SECTION_ID, NewFoodsSection } from './NewFoodsSection'
import { NEW_UNITS_SECTION_ID, NewUnitsReview } from './NewUnitsReview'
import { PendingSummary, type PendingTargets } from './PendingSummary'
import { PROBLEMS_PANEL_ID, ProblemsPanel } from './ProblemsPanel'
import { RepeatGapsReview } from './RepeatGapsReview'
import { ReviewOverview } from './ReviewOverview'
import type { FoodDataCardState } from './useFoodDataCard'

export const VALIDITY_ID = 'diet-validity'
const PENDING_TARGETS: PendingTargets = {
  validity: VALIDITY_ID,
  problems: PROBLEMS_PANEL_ID,
  foods: NEW_FOODS_SECTION_ID,
  units: NEW_UNITS_SECTION_ID,
  dishes: NEW_DISHES_SECTION_ID,
}

const MEAL_OPTIONS = MEAL_ORDER.map((meal) => ({ value: meal, label: MEAL_LABEL[meal] }))
// Solo el número: cuatro opciones con «semanas» no caben a 390 px.
const WEEK_OPTIONS = ROTATION_WEEKS.map((week) => ({ value: String(week), label: String(week) }))

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

type ReviewStepProps = {
  draft: ImportDraft
  catalog: Catalog
  // Las dietas de la casa: la fecha de inicio no puede coincidir con la de otra.
  diets: DietSummary[]
  // Comidas elegidas en «Plan» que pasarían a esta dieta.
  hiddenChoices?: number
  onChange: (draft: ImportDraft) => void
  onEditDish: (id: string) => void
  onEditFood: (id: string) => void
  onBack: () => void
  // Hay cambios hechos a mano: «Volver a pegar» pregunta antes de rehacer la revisión.
  dirty?: boolean
  // «Guardar y elegir las opciones»: guarda la dieta y abre «Elige tus opciones».
  onSave: () => void
  // «Guardar y dejar las opciones propuestas»: guarda la dieta y sus opciones propuestas de una vez.
  onSaveProposed: () => void
  saving: boolean
  // Cuál de los dos guardados está en marcha.
  savingMode?: 'propose' | 'choose' | null
  error: FailureDetail | null
  errorId: string
  // Aviso encima de todo (catálogo vacío).
  notice?: ReactNode
  // Fila (plato o alimento) que se estaba editando: al volver se hace scroll a ella y se enfoca.
  focusId?: string | null
  // «Completar los datos» (vive en la página para que su trabajo sobreviva a abrir un editor).
  foodData: FoodDataCardState
}

export function ReviewStep({
  draft,
  catalog,
  diets,
  hiddenChoices = 0,
  onChange,
  onEditDish,
  onEditFood,
  onBack,
  dirty = false,
  onSave,
  onSaveProposed,
  saving,
  savingMode = null,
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
  const problems = findProblems(draft, catalog)
  const pending = pendingItems(draft, catalog, diets)
  const blocked = pendingTotal(pending) > 0
  const dateError = startDateError(draft.startsOn, '', diets)
  const dateErrorId = useId()
  const line = validityLine(draft.startsOn, draft.firstMeal, diets.some((diet) => diet.startsOn < draft.startsOn))
  const weeksWarning = droppedWeeksWarning(draft.fileWeeks, draft.rotationWeeks)
  const choicesWarning = hiddenChoicesWarning(hiddenChoices)
  // Fecha y semanas arrastran el nombre propuesto mientras nadie lo haya tocado.
  const changeCycle = (next: ImportDraft) => onChange(withProposedName(draft, next))
  const errorFor = (field: ImportField) => (error?.field === field ? errorId : undefined)

  return (
    <>
      <ConfirmBack
        dirty={dirty}
        onBack={onBack}
        label="Volver a pegar"
        detail="Se rehace la revisión desde el texto y perderás los cambios que hayas hecho aquí."
        stayLabel="Seguir revisando"
      />
      <PageHeader title="Revisa la dieta" focusOnMount subtitle={plural(draft.rotationWeeks, 'semana', 'semanas')} />
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <div className="flex flex-col gap-4">
        {notice}

        <Card id={VALIDITY_ID} tabIndex={-1} className="outline-none">
          <CardTitle>Vigencia</CardTitle>
          <Field
            label="Nombre"
            maxLength={DIET_NAME_MAX}
            autoComplete="off"
            errorId={errorFor('name')}
            value={draft.name}
            onChange={(event) => onChange({ ...draft, name: event.target.value })}
          />
          <Field
            label="Empieza el"
            type="date"
            errorId={dateError ? dateErrorId : errorFor('startsOn')}
            value={draft.startsOn}
            onChange={(event) => changeCycle({ ...draft, startsOn: event.target.value })}
          />
          {dateError && (
            <p id={dateErrorId} role="alert" className="-mt-2 text-body text-destructive">
              {dateError}
            </p>
          )}
          <NativeSelect
            label="Primera comida"
            value={draft.firstMeal}
            options={MEAL_OPTIONS}
            onChange={(firstMeal) => onChange({ ...draft, firstMeal })}
          />
          {line && <p className="-mt-2 text-label font-normal text-muted-foreground">{line}</p>}
          {choicesWarning && (
            <p role="status" className="rounded-inner bg-warning-soft px-3 py-2 text-body text-warning-foreground">
              {choicesWarning}
            </p>
          )}
          <Segmented
            label="Semanas"
            showLabel
            inPanel
            options={WEEK_OPTIONS}
            value={String(draft.rotationWeeks)}
            onChange={(weeks) => changeCycle({ ...draft, rotationWeeks: ROTATION_WEEKS.find((week) => String(week) === weeks) ?? draft.rotationWeeks })}
          />
          {weeksWarning && (
            <p role="status" className="rounded-inner bg-warning-soft px-3 py-2 text-body text-warning-foreground">
              {weeksWarning}
            </p>
          )}
        </Card>

        <MenuPreview draft={draft} catalog={catalog} />

        {problems.length > 0 && (
          <ProblemsPanel problems={problems} draft={draft} catalog={catalog} onChange={onChange} showNotice={catalog.foods.length > 0} />
        )}

        <NewFoodsSection draft={draft} catalog={catalog} onEditFood={onEditFood} onChange={onChange} onFocusRow={focusRow} foodData={foodData} />

        <NewUnitsReview draft={draft} catalog={catalog} onChange={onChange} errorId={errorFor('newUnits')} />

        <NewDishesSection draft={draft} catalog={catalog} onEditDish={onEditDish} onChange={onChange} onFocusRow={focusRow} focusId={focusId} />

        <EquivalentsReview draft={draft} catalog={catalog} />

        <RepeatGapsReview draft={draft} onChange={onChange} />

        <ReviewOverview draft={draft} catalog={catalog} />

        <StickySaveBar>
          <PendingSummary items={pending} targets={PENDING_TARGETS} />
          {error && (
            <p id={errorId} role="alert" className="px-1 text-body text-destructive">
              {error.message}
            </p>
          )}
          <Button type="button" disabled={saving || blocked} onClick={onSaveProposed}>
            {saving && savingMode !== 'choose' ? 'Guardando…' : 'Guardar y dejar las opciones propuestas'}
          </Button>
          <Button type="button" variant="outline" disabled={saving || blocked} onClick={onSave}>
            {saving && savingMode === 'choose' ? 'Guardando…' : 'Guardar y elegir las opciones'}
          </Button>
          {!blocked && (
            <p className="px-1 text-label font-normal text-muted-foreground">
              {diets.length > 0
                ? 'Las opciones que marcaste en la dieta anterior se mantienen; lo nuevo, con la primera opción.'
                : 'Cada comida con alternativa, con la primera opción.'}
            </p>
          )}
        </StickySaveBar>
      </div>
    </>
  )
}
