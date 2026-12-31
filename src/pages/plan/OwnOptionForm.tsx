import { BookOpen, Carrot, ChefHat, Info, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { BackButton } from '@/components/BackLink'
import { CheckboxRow } from '@/components/CheckboxRow'
import { Field } from '@/components/Field'
import { FloatingNotice } from '@/components/FloatingNotice'
import { LeaveConfirm } from '@/components/LeaveConfirm'
import { LeaveGuard } from '@/components/LeaveGuard'
import { OwnOptionFormSkeleton } from '@/components/screenSkeletons'
import { NativeSelect } from '@/components/NativeSelect'
import { SEARCH_SELECT_TRIGGER } from '@/components/SearchSelect'
import { Segmented } from '@/components/Segmented'
import { StickySaveBar } from '@/components/StickySaveBar'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { LOAD_FAILED } from '@/lib/catalogErrors'
import { formatDayInline } from '@/lib/dates'
import { dishToDraft, emptyDishDraft, fetchDish, isMainRole, saveDish, validateDishDraft, type Dish, type DishDraft } from '@/lib/dishes'
import { MEAL_LABEL, MEAL_ORDER, mealWithArticle, type MealType } from '@/lib/dietLabels'
import type { Diet } from '@/lib/diets'
import { quickFoodDraft } from '@/lib/foods'
import { focusInvalid } from '@/lib/forms'
import type { SearchOption } from '@/lib/optionSearch'
import {
  OWN_ITEMS_MAX,
  OWN_NAME_MAX,
  appliesToAllDays,
  findDuplicateOwn,
  hasDayChoice,
  itemField,
  missingMains,
  missingMainsText,
  ownNameKey,
  requiresMains,
  targetCount,
  validateOwnOption,
  type OwnItemDraft,
  type OwnOption,
  type OwnOptionDraft,
  type OwnOptionInput,
} from '@/lib/ownOption'
import type { PlannedMeal } from '@/lib/planResolve'
import type { PlanPerson } from '@/lib/planWeek'
import type { FailureDetail } from '@/lib/result'
import { DishEditor } from '@/pages/catalog/DishEditor'
import { QuickFoodForm } from '@/pages/catalog/QuickFoodForm'
import { useNewFood } from '@/pages/catalog/useNewFood'
import { OwnItemRow, type MainsIssue } from './OwnItemRow'
import { allMealsText, alsoInNextDietsText, dishEditedNotice, dishSavedNotice, mealsPlural, onlyThisDayText } from './planText'
import { RecipientPicker } from './RecipientPicker'
import { EVERYONE, recipientIds } from './recipients'
import { useOwnCatalog, type OwnCatalog } from './useOwnCatalog'

// Desde «Plan»: el día y la dieta a los que va la opción (qué días, «queda elegida»).
// Con `people`, se elige a quién queda elegida (por defecto, quien mira).
export type OwnPlanContext = { diet: Diet; planned: PlannedMeal; people?: PlanPerson[]; viewerId?: string }

type OwnOptionFormProps = {
  householdId: string
  meal: MealType
  title: string
  subtitle: string
  backLabel: string
  submitLabel: string
  savingLabel: string
  // Desde «Plan»; sin él (Más › Opciones propias) no hay día ni «queda elegida».
  plan?: OwnPlanContext
  // Para editar: lo que ya lleva y su id (el nombre no choca consigo misma).
  initial?: OwnOptionDraft
  ownId?: string
  // Con él, la comida se elige en el formulario (opción nueva desde Más).
  onMealChange?: (meal: MealType) => void
  // Panel de aviso bajo el título (p. ej. «los cambios valen en todas las dietas»).
  note?: string
  saving: boolean
  error: string | null
  // La opción de la casa que ya existe con ese nombre, si la base lo dijo al guardar.
  duplicateId?: string | null
  onCancel: () => void
  // Con «Cancelar» junto a guardar.
  cancelButton?: boolean
  // `recipients`: ids de quienes la tendrán elegida (sin «Plan», vacío).
  onSave: (input: OwnOptionInput, recipients: string[]) => void
  // Solo desde «Plan»: elegir para ese día la que ya existe.
  onUseExisting?: (existing: OwnOption, recipients: string[]) => void
  onEditExisting: (existing: OwnOption) => void
  // Lo que va tras el formulario (borrar la opción).
  footer?: ReactNode
}

const emptyItem = (key: number, kind: 'dish' | 'food'): OwnItemDraft => ({
  key: `i${key}`,
  target: '',
  amount: '',
  unitId: '',
  kind,
})

const toDishOptions = ({ dishes }: OwnCatalog): SearchOption<string>[] =>
  dishes.map((dish) => ({ value: `dish:${dish.id}`, label: dish.name, group: 'Platos' }))

// Lo que lleva una opción de la casa, para decirlo en un aviso.
const composition = (option: OwnOption): string => option.items.map((item) => item.name).join(', ')

// Sub-vista «Nueva opción» / «Editar opción»: algo que se come y no está en la dieta, para poder planificarlo.
export function OwnOptionForm({
  householdId,
  meal,
  title,
  subtitle,
  backLabel,
  submitLabel,
  savingLabel,
  plan,
  initial,
  ownId,
  onMealChange,
  note,
  saving,
  error,
  duplicateId,
  onCancel,
  cancelButton,
  onSave,
  onUseExisting,
  onEditExisting,
  footer,
}: OwnOptionFormProps) {
  const { catalog, failed, retry, addFood, addDish } = useOwnCatalog(householdId)
  const [name, setName] = useState(initial?.name ?? '')
  const [items, setItems] = useState<OwnItemDraft[]>(() => initial?.items ?? [])
  const [allDays, setAllDays] = useState(() => initial?.allDays ?? false)
  const [light, setLight] = useState(() => initial?.lightDinner ?? false)
  const isLight = meal === 'dinner' && light
  const [invalid, setInvalid] = useState<FailureDetail | null>(null)
  // El nombre ya comprobado (al salir del campo o al guardar): el aviso de duplicado no sale mientras se escribe.
  const [checkedName, setCheckedName] = useState('')
  // Sub-vista «Crear plato nuevo»: su borrador vive aquí, así que la opción conserva lo escrito.
  const [dishDraft, setDishDraft] = useState<DishDraft | null>(null)
  const [dishError, setDishError] = useState<FailureDetail | null>(null)
  const [dishSaving, setDishSaving] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  const [newDishes, setNewDishes] = useState<string[]>([])
  // Se edita un plato ya guardado (para marcarle una principal) sin salir de la opción; `original` dice si cambió.
  const [editing, setEditing] = useState<{ key: string; original: string } | null>(null)
  const [recipient, setRecipient] = useState<string | null>(null)
  // Los alimentos sueltos que ya traía la opción: en almuerzo y cena se pueden conservar o quitar, no añadir.
  const [keptKeys] = useState(() => new Set((initial?.items ?? []).map((item) => item.key)))
  const [notice, setNotice] = useState<string | null>(null)
  // Salir con algo escrito pregunta antes: por la ruta (LeaveGuard) o cerrando la sub-vista de «Plan».
  const [opened] = useState(() => JSON.stringify([initial?.name ?? '', initial?.items ?? [], initial?.allDays ?? false, initial?.lightDinner ?? false]))
  const [asking, setAsking] = useState(false)
  const leaving = useRef(false)
  const nextKey = useRef(1)
  const heading = useRef<HTMLHeadingElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const warning = useRef<HTMLDivElement>(null)
  const dishDiscard = useRef<HTMLDivElement>(null)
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
      ? form.current?.querySelector<HTMLElement>(
          `[data-own-item="${field.slice(5)}"] [aria-invalid="true"], [data-own-item="${field.slice(5)}"] [data-own-fix]`,
        )
      : form.current?.querySelector<HTMLElement>(`[data-own-field="${field}"]`)
    target?.focus()
  }, [invalid])

  // Fila a cuyo selector (o, sin filas, al primer botón de añadir) hay que llevar el foco tras pintar.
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

  const showingDish = dishDraft !== null
  useEffect(() => {
    const key = focusRow.current
    if (key === null || newFood.creating || showingDish) return
    focusRow.current = null
    const row = form.current?.querySelector<HTMLElement>(`[data-own-item="${key}"]`)
    const target = row?.querySelector<HTMLElement>(SEARCH_SELECT_TRIGGER) ?? row
    ;(target ?? form.current?.querySelector<HTMLElement>('[data-own-field="items"]'))?.focus()
  })

  const remove = (key: string) => {
    const index = items.findIndex((item) => item.key === key)
    const neighbour = items[index + 1] ?? items[index - 1]
    focusRow.current = neighbour?.key ?? ''
    setInvalid(null)
    setItems((current) => current.filter((candidate) => candidate.key !== key))
  }

  const add = (kind: 'dish' | 'food') => {
    const row = emptyItem(nextKey.current++, kind)
    setInvalid(null)
    focusRow.current = row.key
    setItems((current) => [...current, row])
  }

  const asksDays = plan ? hasDayChoice(plan.diet, plan.planned.slot) : false
  // El café con leche se suma solo a cada desayuno: ponerlo aquí lo contaría dos veces.
  const drinkOf = plan?.diet.breakfastDrink
  const drink = meal === 'breakfast' && drinkOf ? [drinkOf.coffeeName, drinkOf.milkName].filter(Boolean).join(' y ') : ''
  const message = (field: string) => (invalid?.field === field ? invalid.message : null)

  const update = (next: OwnItemDraft) => {
    setInvalid(null)
    setItems((current) => current.map((item) => (item.key === next.key ? next : item)))
  }

  // La que ya existe con este nombre en esta comida: la que se ve al comprobar, o la que dijo la base al guardar.
  const sameKey = ownNameKey(name) === ownNameKey(checkedName)
  const local = catalog && sameKey ? findDuplicateOwn(catalog.own, meal, name, ownId) : null
  const fromBase = duplicateId
    ? (catalog?.own.find(
        (own) => own.id === duplicateId && own.id !== ownId && ownNameKey(own.name) === ownNameKey(name),
      ) ?? null)
    : null
  const existing = local ?? fromBase
  // La dieta del nutricionista ya trae una con este nombre: se puede crear la tuya, conviven.
  const dietHasName =
    plan && sameKey && ownNameKey(name) !== ''
      ? plan.diet.slots.some(
          (slot) =>
            slot.meal === meal &&
            slot.allOptions.some((option) => !option.own && ownNameKey(option.name) === ownNameKey(name)),
        )
      : false

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (saving || !catalog) return
    const draft = {
      name,
      allDays: plan ? appliesToAllDays(plan.diet, plan.planned.slot, allDays) : false,
      items,
      // Solo si se marca o se quita la marca.
      ...(meal === 'dinner' && (light || initial?.lightDinner) ? { lightDinner: light } : {}),
    }
    // Una cena ligera no tiene que llevar proteína e hidrato principales.
    const rule = requiresMains(meal) && !isLight ? { meal, dishes: catalog.dishes, keptKeys } : undefined
    const result = validateOwnOption(draft, catalog.foods, rule)
    setInvalid(result.error)
    setCheckedName(name)
    if (!result.data) return
    if (findDuplicateOwn(catalog.own, meal, name, ownId)) {
      // El aviso sale con el nombre ya comprobado; se lleva allí el foco.
      requestAnimationFrame(() => warning.current?.focus())
      return
    }
    onSave(result.data, recipients)
  }

  // «Crear plato nuevo»: el formulario de platos de siempre, sin salir de la opción.
  const openDish = () => {
    setEditing(null)
    setInvalid(null)
    setDishError(null)
    setDiscarding(false)
    setDishDraft(emptyDishDraft())
  }
  const editDish = (key: string, dish: Dish) => {
    const draft = dishToDraft(dish, catalog?.foods)
    setEditing({ key, original: JSON.stringify(draft) })
    setInvalid(null)
    setDishError(null)
    setDiscarding(false)
    setDishDraft(draft)
  }
  const dishIsEmpty = (draft: DishDraft) =>
    editing
      ? JSON.stringify(draft) === editing.original
      : draft.name.trim() === '' && draft.ingredients.length === 0 && draft.steps.every((step) => step.trim() === '')
  const leaveDish = () => {
    if (editing) focusRow.current = editing.key
    setEditing(null)
    setDiscarding(false)
    setDishDraft(null)
    setDishError(null)
  }
  const askLeaveDish = () => {
    if (!dishDraft || dishIsEmpty(dishDraft)) return leaveDish()
    setDiscarding(true)
    requestAnimationFrame(() => dishDiscard.current?.focus())
  }

  async function submitDish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!dishDraft || dishSaving) return
    const input = validateDishDraft(dishDraft)
    if (input.error) {
      setDishError(input.error)
      focusInvalid(event.currentTarget)
      return
    }
    setDishSaving(true)
    const saved = await saveDish(householdId, input.data)
    if (saved.error) {
      setDishSaving(false)
      setDishError(saved.error)
      return
    }
    const id = saved.data
    // El plato guardado entra en el catálogo de la opción; si no se puede leer, basta su nombre.
    const read = await fetchDish(id)
    // Al editar, sin poder releerlo no se inventa una copia a medias (guardarla pisaría el plato): se recarga el catálogo.
    if (editing && !read.data) {
      retry()
      setNotice(dishEditedNotice(dishDraft.name.trim()))
      setDishSaving(false)
      leaveDish()
      return
    }
    const created: Dish = read.data ?? {
      id,
      name: dishDraft.name.trim(),
      batchFriendly: dishDraft.batchFriendly,
      fridgeDays: Number(dishDraft.fridgeDays) || 1,
      steps: [],
      ingredients: [],
    }
    addDish(created)
    if (editing) {
      setNotice(dishEditedNotice(created.name))
      setDishSaving(false)
      leaveDish()
      return
    }
    const target = `dish:${id}` as const
    const key = `i${nextKey.current++}`
    setItems((current) => [...current, { key, target, amount: '', unitId: '', kind: 'dish' }])
    setNewDishes((current) => [...current, key])
    focusRow.current = key
    setNotice(dishSavedNotice(created.name))
    setDishSaving(false)
    leaveDish()
  }

  // Con quién mira entre las personas de la casa se puede elegir; una casa de una persona no pregunta.
  const people = plan?.people ?? []
  const choosesRecipient = people.length > 1
  const chosenRecipient = recipient ?? (people.some((person) => person.userId === plan?.viewerId) ? plan!.viewerId! : EVERYONE)
  const recipients = choosesRecipient ? recipientIds(chosenRecipient, people) : people.map((person) => person.userId)
  const mainsRequired = requiresMains(meal) && !isLight
  const adjusts = items.some((item) => item.target.startsWith('dish:') || item.role !== undefined)

  // Almuerzo y cena: en la fila del primer plato, lo que le falta a la opción y cómo arreglarlo.
  const mainsIssue = (): { key: string; row: OwnItemDraft; dish: Dish; issue: MainsIssue } | null => {
    if (!catalog || !mainsRequired) return null
    const row = items.find((item) => item.target.startsWith('dish:'))
    const dish = row && catalog.dishes.find((candidate) => row.target === `dish:${candidate.id}`)
    const missing = missingMains(items, catalog.dishes)
    if (!row || !dish || (!missing.protein && !missing.carb)) return null
    const marked = dish.ingredients.filter((ingredient) => isMainRole(ingredient.role))
    const role = marked[0]?.role === 'main_carb' ? 'el hidrato' : 'la proteína'
    const dishCount = items.filter((item) => item.target.startsWith('dish:')).length
    const what = missingMainsText(missing)
    const both = missing.protein && missing.carb
    return {
      key: row.key,
      row,
      dish,
      issue: {
        title: `${dishCount > 1 ? 'A la opción le falta' : 'Le falta'} ${what}.`,
        detail:
          marked.length === 0
            ? 'Este plato no tiene marcada ninguna principal.'
            : `Este plato solo tiene marcada ${role}: ${marked.map((item) => item.foodName.toLowerCase()).join(', ')}.`,
        markLabel: `Marcar ${both ? 'las principales' : missing.carb ? 'el hidrato' : 'la proteína'} en el plato`,
        help: `Si editas el plato, cambia en todas las comidas donde lo uses. También puedes añadir debajo otro plato que ${
          both ? 'las lleve' : missing.carb ? 'lleve el hidrato' : 'lleve la proteína'
        }.`,
      },
    }
  }
  const issue = mainsIssue()

  const nameError = message('name')
  const itemsError = message('items')
  const optionName = name.trim()

  const dirty = JSON.stringify([name, items, allDays, light]) !== opened
  // Guardando no se pregunta: quien guarda navega o cierra al terminar.
  const leaveGuard = (
    <LeaveGuard
      when={() => (dirty || (dishDraft !== null && !dishIsEmpty(dishDraft))) && !saving && !leaving.current}
      question="¿Salir sin guardar la opción?"
    />
  )
  const cancel = () => {
    if (dirty && !saving) setAsking(true)
    else onCancel()
  }

  if (newFood.creating) {
    return (
      <>
        <QuickFoodForm
          initial={quickFoodDraft({ name: newFood.prefill.name, mercadonaProduct: newFood.prefill.product ?? null, skipNameSearch: newFood.prefill.manual })}
          backLabel="Volver a la opción nueva"
          context="Para la opción nueva"
          busy={newFood.busy}
          error={newFood.error}
          onSubmit={(_, input) => void newFood.save(input)}
          onCancel={newFood.cancel}
        />
        {leaveGuard}
      </>
    )
  }

  if (dishDraft && catalog) {
    return (
      <>
        <DishEditor
          householdId={householdId}
          foods={catalog.foods}
          onFoodAdded={addFood}
          draft={dishDraft}
          setDraft={(update) => setDishDraft((current) => current && update(current))}
          top={
            <>
              <BackButton onClick={askLeaveDish} label="Volver a la opción" />
              <header className="pb-4">
                <h1 className="text-display">{editing ? 'Editar plato' : 'Nuevo plato'}</h1>
                <p className="text-body text-muted-foreground [overflow-wrap:anywhere]">
                  {optionName ? `Para la opción «${optionName}»` : 'Para la opción nueva'}
                </p>
              </header>
            </>
          }
          error={dishError}
          saving={dishSaving}
          submitLabel="Guardar plato y volver"
          savingLabel="Guardando…"
          onSubmit={(event) => void submitDish(event)}
          saveBarExtra={
            <Button type="button" variant="outline" onClick={askLeaveDish}>
              Cancelar
            </Button>
          }
          after={
            discarding && (
              <div
                ref={dishDiscard}
                tabIndex={-1}
                role="group"
                aria-label="Descartar plato"
                className="flex flex-col gap-2 rounded-inner bg-secondary p-2.5 outline-none"
              >
                <p className="text-body font-[650]">{editing ? '¿Descartar los cambios del plato?' : '¿Descartar el plato?'}</p>
                <p className="text-label font-normal text-muted-foreground">Lo escrito no se guardará.</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="destructive" className="flex-1 whitespace-nowrap" onClick={leaveDish}>
                    Descartar plato
                  </Button>
                  <Button type="button" variant="outline" className="flex-1 whitespace-nowrap" onClick={() => setDiscarding(false)}>
                    Seguir editando
                  </Button>
                </div>
              </div>
            )
          }
        />
        {leaveGuard}
      </>
    )
  }

  const full = items.length >= OWN_ITEMS_MAX
  const shownError = existing ? null : error

  return (
    <div className="flex flex-col gap-4">
      <BackButton onClick={cancel} label={backLabel} />
      <header>
        <h1 ref={heading} tabIndex={-1} className="text-display outline-none">
          {title}
        </h1>
        <p className="text-body text-muted-foreground">{subtitle}</p>
      </header>
      {note && (
        <p className="flex items-start gap-2.5 rounded-card bg-secondary px-3 py-[11px] text-[13.5px]">
          <Info className="mt-0.5 size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
          <span>{note}</span>
        </p>
      )}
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
        <OwnOptionFormSkeleton />
      ) : (
        <form ref={form} noValidate onSubmit={submit} className="flex flex-col gap-3">
          {onMealChange && (
            <Card>
              <NativeSelect
                label="Comida"
                value={meal}
                options={MEAL_ORDER.map((value) => ({ value, label: MEAL_LABEL[value] }))}
                onChange={onMealChange}
              />
            </Card>
          )}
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
              onBlur={() => setCheckedName(name)}
            />
            {nameError && !existing && (
              <p id="own-error-name" role="alert" className="text-body text-destructive">
                {nameError}
              </p>
            )}
            {existing && (
              <div
                ref={warning}
                tabIndex={-1}
                role="status"
                aria-label="Nombre repetido"
                className="flex flex-col gap-2 rounded-inner bg-warning-soft p-2.5 text-warning-foreground outline-none"
              >
                <p className="flex items-start gap-2.5 text-[13.5px] [overflow-wrap:anywhere]">
                  <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
                  <span>
                    <strong>{`Ya tenéis «${existing.name}» en ${mealsPlural(meal)}.`}</strong>
                    {existing.items.length > 0 && ` Lleva ${composition(existing)}.`}
                  </span>
                </p>
                {onUseExisting && (
                  <Button type="button" onClick={() => onUseExisting(existing, recipients)}>
                    Usar la existente
                  </Button>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="min-w-fit flex-1 whitespace-nowrap"
                    onClick={() => {
                      // Elegir la que ya existe descarta lo escrito a propósito.
                      leaving.current = true
                      onEditExisting(existing)
                    }}
                  >
                    Editar la existente
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-w-fit flex-1 whitespace-nowrap"
                    onClick={() => form.current?.querySelector<HTMLElement>('[data-own-field="name"]')?.focus()}
                  >
                    Cambiar el nombre
                  </Button>
                </div>
              </div>
            )}
            {meal === 'dinner' && (
              <CheckboxRow
                label="Sirve como cena ligera"
                detail="Si un día te pasas, te la propongo la primera."
                checked={light}
                onChange={(checked) => {
                  setInvalid(null)
                  setLight(checked)
                }}
              />
            )}
            {!existing && dietHasName && (
              <p className="flex items-start gap-2.5 text-label font-normal text-muted-foreground">
                <Info className="mt-0.5 size-4 shrink-0" strokeWidth={1.9} aria-hidden />
                <span>
                  {`La dieta ya trae una «${optionName}». Si la tuya es igual, saldrá solo la de la dieta; si cambia algo, las dos.`}
                </span>
              </p>
            )}
          </Card>
          <Card className={existing ? 'opacity-60' : undefined}>
            <CardTitle>Qué lleva</CardTitle>
            <p className="text-label font-normal text-muted-foreground">
              {mainsRequired
                ? `En ${mealWithArticle(meal)} la opción tiene que llevar proteína e hidrato principales. Los gramos se calculan para cada persona.`
                : 'Los platos se ajustan a cada persona. En un alimento suelto, marca si es proteína o hidrato para que también se ajuste, o déjalo en «Fijo» y, si quieres, pon tú la cantidad.'}
            </p>
            {drink && (
              <p className="text-label font-normal text-muted-foreground">
                Cada desayuno ya lleva {drink}: no hace falta añadirlo.
              </p>
            )}
            {items.length > 0 && (
              <ul className="flex flex-col gap-2">
                {items.map((item, index) => (
                  <OwnItemRow
                    key={item.key}
                    item={item}
                    number={index + 1}
                    foods={catalog.foods}
                    dishes={dishOptions}
                    food={catalog.foods.find((food) => item.target === `food:${food.id}`)}
                    isNew={newDishes.includes(item.key)}
                    meal={meal}
                    mainsIssue={issue?.key === item.key ? issue.issue : undefined}
                    onMarkDish={() => issue && editDish(issue.key, issue.dish)}
                    onChangeDish={() => {
                      if (!issue) return
                      focusRow.current = issue.key
                      setNewDishes((current) => current.filter((key) => key !== issue.key))
                      update({ ...issue.row, target: '', kind: 'dish' })
                    }}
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
            )}
            {itemsError && (
              <p role="alert" className="text-body text-destructive">
                {itemsError}
              </p>
            )}
            {!full && (
              <div className="flex flex-col gap-2">
                <p className="mt-1 text-label text-muted-foreground">Añadir</p>
                <Button type="button" variant="outline" data-own-field="items" onClick={() => add('dish')}>
                  <BookOpen strokeWidth={1.9} aria-hidden />
                  Elegir plato de la biblioteca
                </Button>
                <Button type="button" variant="outline" onClick={openDish}>
                  <ChefHat strokeWidth={1.9} aria-hidden />
                  Crear plato nuevo
                </Button>
                {!mainsRequired && (
                  <Button type="button" variant="outline" onClick={() => add('food')}>
                    <Carrot strokeWidth={1.9} aria-hidden />
                    Alimento suelto
                  </Button>
                )}
              </div>
            )}
          </Card>
          {plan && asksDays && (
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
                  ? `Se podrá elegir en ${allMealsText(meal, targetCount(plan.diet, plan.planned.slot))} de «${plan.diet.name}» y seguirá en las dietas que vengan.`
                  : `${onlyThisDayText(plan.planned.date, plan.planned.slot.week, plan.diet.rotationWeeks)} En las dietas que vengan saldrá en todos los días de esa comida.`}
              </p>
            </Card>
          )}
          {plan && choosesRecipient && (
            <RecipientPicker
              people={people}
              planned={plan.planned}
              value={chosenRecipient}
              onChange={setRecipient}
              adjusts={adjusts}
              rotates={!mainsRequired}
              alsoNextDiets={!asksDays}
            />
          )}
          {plan && !choosesRecipient && (
            <p className="text-label font-normal text-muted-foreground">
              {`Queda elegida el ${formatDayInline(plan.planned.date)}.`}
              {!asksDays && ` ${alsoInNextDietsText}`}
            </p>
          )}
          <FloatingNotice message={notice} onDismiss={() => setNotice(null)} />
          <StickySaveBar>
            {shownError && (
              <p role="alert" className="px-1 text-body text-destructive">
                {shownError}
              </p>
            )}
            <Button type="submit" aria-disabled={saving || undefined} className="aria-disabled:opacity-50">
              {saving ? savingLabel : submitLabel}
            </Button>
            {cancelButton && (
              <Button type="button" variant="outline" onClick={cancel}>
                Cancelar
              </Button>
            )}
          </StickySaveBar>
          {footer}
        </form>
      )}
      {asking && (
        <LeaveConfirm
          question="¿Salir sin guardar la opción?"
          onStay={() => setAsking(false)}
          onLeave={() => {
            leaving.current = true
            onCancel()
          }}
          className="sticky bottom-24 z-10"
        />
      )}
      {leaveGuard}
    </div>
  )
}
