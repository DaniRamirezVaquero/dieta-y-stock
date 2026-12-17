import { Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { BackButton } from '@/components/BackLink'
import { Field } from '@/components/Field'
import { Loading } from '@/components/Loading'
import { SEARCH_SELECT_TRIGGER } from '@/components/SearchSelect'
import { Segmented } from '@/components/Segmented'
import { StickySaveBar } from '@/components/StickySaveBar'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { LOAD_FAILED } from '@/lib/catalogErrors'
import { formatDayInline, formatDayLong } from '@/lib/dates'
import { MEAL_LABEL } from '@/lib/dietLabels'
import type { Diet } from '@/lib/diets'
import { quickFoodDraft } from '@/lib/foods'
import type { SearchOption } from '@/lib/optionSearch'
import {
  OWN_ITEMS_MAX,
  OWN_NAME_MAX,
  appliesToAllDays,
  defaultAllDays,
  hasDayChoice,
  itemField,
  targetCount,
  validateOwnOption,
  type OwnItemDraft,
  type OwnOptionInput,
} from '@/lib/ownOption'
import type { PlannedMeal } from '@/lib/planResolve'
import type { FailureDetail } from '@/lib/result'
import { QuickFoodForm } from '@/pages/catalog/QuickFoodForm'
import { OwnItemRow } from './OwnItemRow'
import { allMealsText, onlyThisDayText } from './planText'
import { useNewFood } from '@/pages/catalog/useNewFood'
import { useOwnCatalog, type OwnCatalog } from './useOwnCatalog'

type OwnOptionFormProps = {
  householdId: string
  meal: PlannedMeal
  diet: Diet
  saving: boolean
  error: string | null
  onCancel: () => void
  onSave: (input: OwnOptionInput) => void
}

const emptyItem = (key: number): OwnItemDraft => ({ key: `i${key}`, target: '', amount: '', unitId: '' })

const toDishOptions = ({ dishes }: OwnCatalog): SearchOption<string>[] =>
  dishes.map((dish) => ({ value: `dish:${dish.id}`, label: dish.name, group: 'Platos' }))

// Sub-vista «Nueva opción»: algo que se come y no está en la dieta, para poder planificarlo.
export function OwnOptionForm({ householdId, meal, diet, saving, error, onCancel, onSave }: OwnOptionFormProps) {
  const { catalog, failed, retry, addFood } = useOwnCatalog(householdId)
  const [name, setName] = useState('')
  const [items, setItems] = useState<OwnItemDraft[]>(() => [emptyItem(0)])
  const [allDays, setAllDays] = useState(() => defaultAllDays(meal.meal))
  const [invalid, setInvalid] = useState<FailureDetail | null>(null)
  const nextKey = useRef(1)
  const heading = useRef<HTMLHeadingElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const dishOptions = useMemo(() => (catalog ? toDishOptions(catalog) : []), [catalog])

  // Es una pantalla nueva: se entra arriba y con el foco en el título.
  useEffect(() => {
    window.scrollTo(0, 0)
    heading.current?.focus()
  }, [])

  // El foco va al campo que falla (una fila sin elegir, a su selector).
  useEffect(() => {
    const field = invalid?.field
    if (!field) return
    const target = field.startsWith('item:')
      ? form.current?.querySelector<HTMLElement>(`[data-own-item="${field.slice(5)}"] [aria-invalid="true"]`)
      : form.current?.querySelector<HTMLElement>(`[data-own-field="${field}"]`)
    target?.focus()
  }, [invalid])

  // Fila a cuyo selector (o, sin filas, al botón de añadir) hay que llevar el foco tras pintar.
  const focusRow = useRef<string | null>(null)
  const newFood = useNewFood(householdId, {
    onFood: addFood,
    onCreated: (key, food) =>
      setItems((current) =>
        current.map((item) => (item.key === key ? { ...item, target: `food:${food.id}`, amount: '', unitId: '' } : item)),
      ),
    onClose: (key) => {
      focusRow.current = key
    },
  })

  useEffect(() => {
    const key = focusRow.current
    if (key === null || newFood.creating) return
    focusRow.current = null
    const trigger = form.current?.querySelector<HTMLElement>(`[data-own-item="${key}"] ${SEARCH_SELECT_TRIGGER}`)
    ;(trigger ?? form.current?.querySelector<HTMLElement>('[data-own-field="items"]'))?.focus()
  })

  const remove = (key: string) => {
    const index = items.findIndex((item) => item.key === key)
    const neighbour = items[index + 1] ?? items[index - 1]
    focusRow.current = neighbour?.key ?? ''
    setInvalid(null)
    setItems((current) => current.filter((candidate) => candidate.key !== key))
  }

  const asksDays = hasDayChoice(diet, meal.slot)
  // El café con leche se suma solo a cada desayuno: ponerlo aquí lo contaría dos veces.
  const { coffeeName, milkName } = diet.breakfastDrink
  const drink = meal.meal === 'breakfast' ? [coffeeName, milkName].filter(Boolean).join(' y ') : ''
  const message = (field: string) => (invalid?.field === field ? invalid.message : null)

  const update = (next: OwnItemDraft) => {
    setInvalid(null)
    setItems((current) => current.map((item) => (item.key === next.key ? next : item)))
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (saving || !catalog) return
    const draft = { name, allDays: appliesToAllDays(diet, meal.slot, allDays), items }
    const result = validateOwnOption(draft, catalog.foods)
    setInvalid(result.error)
    if (result.data) onSave(result.data)
  }

  const nameError = message('name')
  const itemsError = message('items')

  if (newFood.creating) {
    return (
      <QuickFoodForm
        initial={quickFoodDraft({ name: newFood.prefill.name, mercadonaProduct: newFood.prefill.product ?? null })}
        backLabel="Volver a la opción nueva"
        context="Para la opción nueva"
        busy={newFood.busy}
        error={newFood.error}
        onSubmit={(_, input) => void newFood.save(input)}
        onCancel={newFood.cancel}
      />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <BackButton onClick={onCancel} label="Volver al plan" />
      <header>
        <h1 ref={heading} tabIndex={-1} className="text-display outline-none">
          Nueva opción
        </h1>
        <p className="text-body text-muted-foreground">{`${MEAL_LABEL[meal.meal]} · ${formatDayLong(meal.date)}`}</p>
      </header>
      {failed ? (
        <Card>
          <p role="alert" className="text-body text-destructive">
            {LOAD_FAILED}
          </p>
          <Button type="button" variant="outline" onClick={retry}>
            Reintentar
          </Button>
        </Card>
      ) : !catalog ? (
        <Loading />
      ) : (
        <form ref={form} noValidate onSubmit={submit} className="flex flex-col gap-3">
          <Card>
            <Field
              data-own-field="name"
              label="Nombre"
              autoComplete="off"
              maxLength={OWN_NAME_MAX}
              placeholder="Ej. Tostada con tomate y jamón"
              value={name}
              errorId={nameError ? 'own-error-name' : undefined}
              onChange={(event) => {
                setInvalid(null)
                setName(event.target.value)
              }}
            />
            {nameError && (
              <p id="own-error-name" role="alert" className="text-body text-destructive">
                {nameError}
              </p>
            )}
          </Card>
          <Card>
            <CardTitle>Qué lleva</CardTitle>
            <p className="text-label font-normal text-muted-foreground">
              Los platos se ajustan a cada persona; en los alimentos sueltos, la cantidad es la de cada uno y, sin ella,
              no cuenta en las kcal.
            </p>
            {drink && (
              <p className="text-label font-normal text-muted-foreground">
                Cada desayuno ya lleva {drink}: no hace falta añadirlo.
              </p>
            )}
            <ul className="flex flex-col gap-2">
              {items.map((item, index) => (
                <OwnItemRow
                  key={item.key}
                  item={item}
                  number={index + 1}
                  foods={catalog.foods}
                  dishes={dishOptions}
                  food={catalog.foods.find((food) => item.target === `food:${food.id}`)}
                  error={message(itemField(item.key))}
                  onChange={update}
                  onRemove={() => remove(item.key)}
                  onCreateFood={(prefill) => {
                    setInvalid(null)
                    newFood.start(item.key, prefill)
                  }}
                />
              ))}
            </ul>
            {itemsError && (
              <p role="alert" className="text-body text-destructive">
                {itemsError}
              </p>
            )}
            {items.length < OWN_ITEMS_MAX && (
              <Button
                type="button"
                variant="outline"
                data-own-field="items"
                onClick={() => {
                  setInvalid(null)
                  setItems((current) => [...current, emptyItem(nextKey.current++)])
                }}
              >
                <Plus strokeWidth={1.9} aria-hidden />
                Añadir plato o alimento
              </Button>
            )}
          </Card>
          {asksDays && (
            <Card>
              <Segmented
                label="¿Qué días?"
                showLabel
                inPanel
                options={[
                  { value: 'all', label: 'Todos los días' },
                  { value: 'one', label: 'Solo este día' },
                ]}
                value={allDays ? 'all' : 'one'}
                onChange={(value) => setAllDays(value === 'all')}
              />
              <p className="text-label font-normal text-muted-foreground">
                {allDays
                  ? `Se podrá elegir en ${allMealsText(meal.meal, targetCount(diet, meal.slot))} de «${diet.name}».`
                  : onlyThisDayText(meal.date, meal.slot.week, diet.rotationWeeks)}
              </p>
            </Card>
          )}
          <p className="text-label font-normal text-muted-foreground">
            Queda elegida el {formatDayInline(meal.date)}.
          </p>
          <StickySaveBar>
            {error && (
              <p role="alert" className="px-1 text-body text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" aria-disabled={saving || undefined} className="aria-disabled:opacity-50">
              {saving ? 'Añadiendo…' : 'Añadir opción'}
            </Button>
          </StickySaveBar>
        </form>
      )}
    </div>
  )
}
