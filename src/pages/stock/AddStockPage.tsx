import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { LeaveGuard } from '@/components/LeaveGuard'
import { CheckboxRow } from '@/components/CheckboxRow'
import { Field } from '@/components/Field'
import { AddStockSkeleton } from '@/components/screenSkeletons'
import { NativeSelect } from '@/components/NativeSelect'
import { PageHeader } from '@/components/PageHeader'
import { Segmented } from '@/components/Segmented'
import { FoodSearchSelect } from '@/components/FoodSearchSelect'
import { SEARCH_SELECT_TRIGGER, SearchSelect } from '@/components/SearchSelect'
import { StickySaveBar } from '@/components/StickySaveBar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LOCATION_LABEL, options, type StorageLocation } from '@/lib/catalogLabels'
import { setFoodPresence } from '@/lib/foodPresence'
import {
  createFood,
  pendingFoodId,
  quickFoodDraft,
  recoverPendingFood,
  toPendingFood,
  type Food,
  type PendingFood,
  type SaveFoodInput,
} from '@/lib/foods'
import { focusInvalid } from '@/lib/forms'
import { todayISO } from '@/lib/dates'
import { draftsToSave, freeNumbers, toPackInputs } from '@/lib/packDraft'
import { proposePacks } from '@/lib/packProposal'
import type { FoodPrefill } from '@/lib/productDraft'
import type { SearchOption } from '@/lib/optionSearch'
import { parseDecimal } from '@/lib/nutrition'
import type { FailureDetail, Result } from '@/lib/result'
import { addStock, setStockOpenedOn } from '@/lib/stock'
import { foodPack, isLooseFood } from '@/lib/foodPack'
import { displayUnit } from '@/lib/stockView'
import { packEntryText } from '@/lib/stockPacks'
import { ROUTES, stockItemPath, stockLocationPath } from '@/routes/paths'
import { QuickFoodForm } from '@/pages/catalog/QuickFoodForm'
import { PlanLoadError } from '../plan/PlanLoadError'
import { PacksFold } from './PacksFold'
import { usePackDraft } from './usePackDraft'
import { useMealNeeds } from './useMealNeeds'
import { useStockData } from './useStockData'

type Kind = 'food' | 'dish'
type FormField = 'food' | 'dish' | 'quantity' | 'openedOn'

const KIND_OPTIONS = [
  { value: 'food' as const, label: 'Alimento' },
  { value: 'dish' as const, label: 'Plato preparado' },
]
const LOCATION_OPTIONS = options(LOCATION_LABEL)
const GRAMS = 'g'
// Unidad «paquete» del producto de Mercadona, cuando el alimento no tiene una unidad propia con ese nombre.
const PACK = '__pack__'
const NOT_CHOSEN = ''
const PACKS_KEY = 'add'
// Aquí solo se crea un alimento a la vez: una clave fija basta para ligar lo guardado a lo escrito.
const STOCK_FOOD_KEY = 'stock'
const STAPLE_NOT_STOCKED = 'Los básicos de despensa no van al stock.'
const SAVED_NOT_RELOADED = 'Se ha guardado, pero no hemos podido recargar el catálogo. Vuelve a intentarlo.'
const DEFAULT_DISH_LOCATION: StorageLocation = 'fridge'
const MAX_GRAMS = 100000
const MAX_SERVINGS = 100
const GRAM_DECIMALS = 100

const byName = new Intl.Collator('es')

// «g» o el nombre de una de las unidades del alimento: la de ración o de compra si tiene, si no gramos.
function defaultUnitOf(food: Food | undefined): string {
  return displayUnit(food)?.name ?? GRAMS
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

// Con paquete conocido (unidad de compra propia o envase del producto), se da de alta en paquetes por defecto.
function defaultUnitFor(food: Food | undefined): string {
  const pack = foodPack(food)
  if (!food || !pack || food.stockMode === 'presence') return defaultUnitOf(food)
  return food.units.find((candidate) => sameName(candidate.name, pack.name))?.name ?? PACK
}

export function AddStockPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? (auth.membership?.householdId ?? null) : null
  const navigate = useNavigate()
  const errorId = useId()
  const { data, loadError, reload } = useStockData(householdId)
  const [searchParams] = useSearchParams()
  const presetFoodId = searchParams.get('alimento')
  const [presetApplied, setPresetApplied] = useState(false)

  const [kind, setKind] = useState<Kind>('food')
  const [foodId, setFoodId] = useState(NOT_CHOSEN)
  const [dishId, setDishId] = useState(NOT_CHOSEN)
  const [quantity, setQuantity] = useState('')
  const [unit, setUnit] = useState(GRAMS)
  // El «1» lo ha puesto la app (la unidad es el paquete): al cambiar de unidad se quita; lo escrito a mano, no.
  const [prefilled, setPrefilled] = useState(false)
  const [location, setLocation] = useState<StorageLocation>('fridge')
  const [locationTouched, setLocationTouched] = useState(false)
  const [opened, setOpened] = useState(false)
  // Vacío = hoy.
  const [openedOn, setOpenedOn] = useState('')
  const [error, setError] = useState<{
    message: string
    field?: FormField
  } | null>(null)
  const [saving, setSaving] = useState(false)
  // Sub-vista «Nuevo alimento»: lo escrito en el formulario sigue en los useState de arriba.
  const [creating, setCreating] = useState(false)
  const [creatingPrefill, setCreatingPrefill] = useState<FoodPrefill>({ name: '' })
  const [creatingBusy, setCreatingBusy] = useState(false)
  const [createError, setCreateError] = useState<FailureDetail | null>(null)
  // Alimento ya guardado cuya lectura falló (ligado a lo guardado): reintentar con lo mismo no lo vuelve a crear.
  const pendingFood = useRef<PendingFood | null>(null)
  const leaving = useRef(false)
  const [announcement, setAnnouncement] = useState('')
  const focusAfterReturn = useRef(false)
  useEffect(() => {
    if (!focusAfterReturn.current || creating) return
    const select = document.querySelector<HTMLElement>(`form ${SEARCH_SELECT_TRIGGER}`)
    if (!select) return
    focusAfterReturn.current = false
    select.focus({ preventScroll: true })
  })

  const foods = useMemo(
    () =>
      [...(data?.foods.values() ?? [])].filter((food) => !food.isStaple && !food.household).sort((a, b) => byName.compare(a.name, b.name)),
    [data],
  )
  const dishes = useMemo(
    () => [...(data?.dishes.values() ?? [])].sort((a, b) => byName.compare(a.name, b.name)),
    [data],
  )
  const dishChoices = useMemo<SearchOption<string>[]>(
    () => dishes.map((candidate) => ({ value: candidate.id, label: candidate.name })),
    [dishes],
  )
  const food = data?.foods.get(foodId)
  const pack = foodPack(food)
  // De un alimento «hay / no hay» no se apunta cantidad ni sitio: solo que hay.
  const presenceOnly = kind === 'food' && food?.stockMode === 'presence'
  const today = todayISO()
  const needs = useMealNeeds(householdId, today)
  // Paquetes numerados (fase 54): solo lo de la carnicería que va al congelador cerrado.
  const withPacks = kind === 'food' && !presenceOnly && !opened && location === 'freezer' && food?.store === 'butcher'
  const typedGrams = parseDecimal(quantity)
  const boughtGrams = withPacks && typedGrams !== null && typedGrams > 0 ? gramsOf(typedGrams) : 0
  const propose = (grams: number) =>
    withPacks && data && food && needs && grams > 0
      ? proposePacks({ needs, catalog: { foods: data.foods, dishes: data.dishes }, foodId: food.id, purchaseDate: today, quantity: grams }).packs
      : []
  // Lo editado de los paquetes se mantiene al corregir la cantidad (#287): lo identifica lo que piden las comidas.
  const { viewOf, actionsOf, setTotal, undo, discard } = usePackDraft(
    { [PACKS_KEY]: propose(boughtGrams) },
    { [PACKS_KEY]: propose(Number.MAX_SAFE_INTEGER) },
  )
  const packView = viewOf(PACKS_KEY, boughtGrams, boughtGrams)
  const hasPacks = withPacks && boughtGrams > 0 && packView.drafts.length > 0
  const packNumbers = freeNumbers(
    (data?.items ?? []).flatMap((item) => (item.pack ? [item.pack.no] : [])),
    draftsToSave(packView.drafts, boughtGrams).length,
  )
  const packActions = actionsOf(PACKS_KEY, boughtGrams, boughtGrams)
  const invalid = (field: FormField) => (error?.field === field ? errorId : undefined)
  // El mensaje va justo debajo del campo que falla.
  const fieldError = (field: FormField) =>
    error?.field === field ? (
      <p id={errorId} role="alert" className="text-body text-destructive">
        {error.message}
      </p>
    ) : null

  function startCreating(prefill: FoodPrefill) {
    setCreatingPrefill(prefill)
    setCreateError(null)
    pendingFood.current = null
    setCreating(true)
  }

  function chooseFood(id: string, created?: Food) {
    selectFood(id, created ?? data?.foods.get(id))
  }

  const prefill = (next: boolean) => {
    if (next && (quantity === '' || prefilled)) {
      setQuantity('1')
      setPrefilled(true)
    } else if (!next && prefilled) {
      setQuantity('')
      setPrefilled(false)
    }
  }

  const isPackUnit = (name: string, chosen: Food | undefined): boolean => {
    const chosenPack = foodPack(chosen)
    return !!chosenPack && (name === PACK || sameName(name, chosenPack.name))
  }

  function chooseUnit(next: string) {
    setUnit(next)
    prefill(isPackUnit(next, food))
  }

  const typeQuantity = (text: string) => {
    setQuantity(text)
    setPrefilled(false)
  }

  function selectFood(id: string, chosen: Food | undefined) {
    discard(PACKS_KEY)
    setFoodId(id)
    const next = defaultUnitFor(chosen)
    setUnit(next)
    prefill(chosen?.stockMode !== 'presence' && isPackUnit(next, chosen))
    if (chosen && !locationTouched) setLocation(chosen.location)
  }

  // Desde la ficha de un alimento (?alimento=) llega ya elegido, una sola vez: se ajusta al renderizar, sin efecto.
  if (!presetApplied && data && presetFoodId) {
    setPresetApplied(true)
    const preset = data.foods.get(presetFoodId)
    if (preset && !preset.isStaple && !preset.household) selectFood(preset.id, preset)
  }

  // Foco en el desplegable «Alimento»: se pide aquí y se cumple en el efecto, ya pintado el formulario de stock.
  const focusFoodSelect = () => {
    focusAfterReturn.current = true
  }

  // Al cancelar con un alimento ya guardado (falló la lectura), se intenta traer a la lista para no perderlo.
  function cancelCreating() {
    const pending = pendingFood.current
    pendingFood.current = null
    setCreating(false)
    focusFoodSelect()
    if (pending) void recoverPendingFood(pending).then((food) => food && void reload())
  }

  async function handleCreateFood(input: SaveFoodInput) {
    if (!householdId) return
    setCreatingBusy(true)
    const result = await createFood(householdId, input, pendingFoodId(pendingFood.current, STOCK_FOOD_KEY, input))
    pendingFood.current = toPendingFood(STOCK_FOOD_KEY, input, result.savedId)
    if (result.error || !result.food) {
      setCreatingBusy(false)
      setCreateError(result.error)
      return
    }
    const created = result.food
    const reloaded = await reload()
    setCreatingBusy(false)
    if (!reloaded) {
      setCreateError({ message: SAVED_NOT_RELOADED })
      return
    }
    pendingFood.current = null
    setCreating(false)
    focusFoodSelect()
    // Un básico de despensa no se puede meter en el stock: se vuelve al formulario con el aviso.
    if (created.isStaple) {
      setError({ message: STAPLE_NOT_STOCKED, field: 'food' })
      return
    }
    setError(null)
    chooseFood(created.id, created)
    setAnnouncement(`Alimento «${created.name}» creado y elegido.`)
  }

  function chooseKind(next: Kind) {
    setKind(next)
    setError(null)
    // El «1» era de paquetes, no de raciones.
    prefill(next === 'food' && food?.stockMode !== 'presence' && isPackUnit(unit, food))
    if (!locationTouched) setLocation(next === 'dish' ? DEFAULT_DISH_LOCATION : (food?.location ?? 'fridge'))
  }

  function gramsOf(typed: number): number {
    const unitGrams = unit === PACK ? (pack?.grams ?? 1) : (food?.units.find((candidate) => candidate.name === unit)?.grams ?? 1)
    return Math.round(typed * unitGrams * GRAM_DECIMALS) / GRAM_DECIMALS
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fail = (message: string, field: FormField) => {
      setError({ message, field })
      focusInvalid(form)
    }
    const typed = parseDecimal(quantity)

    if (!householdId) return
    let request: () => Promise<Result<string | null>>
    let destination = location
    // Abierto de antes: se apunta su fecha nada más entrar.
    let backdated: string | null = null
    if (presenceOnly) {
      destination = food.location
      request = () => setFoodPresence(householdId, food.id, true)
    } else if (kind === 'food') {
      if (!food) return fail('Elige un alimento.', 'food')
      if (typed === null || typed <= 0) return fail('Pon una cantidad mayor que 0.', 'quantity')
      const grams = gramsOf(typed)
      if (grams <= 0) return fail('Pon una cantidad mayor que 0.', 'quantity')
      if (grams > MAX_GRAMS) return fail('Esa cantidad es demasiado grande.', 'quantity')
      const packs = hasPacks ? toPackInputs(draftsToSave(packView.drafts, grams)) : null
      if (opened && openedOn && openedOn > todayISO()) return fail('Esa fecha aún no ha llegado.', 'openedOn')
      if (opened && openedOn && openedOn < todayISO() && !isLooseFood(food)) backdated = openedOn
      request = () =>
        addStock(householdId, {
          kind: 'entry',
          foodId: food.id,
          quantity: grams,
          location,
          opened,
          ...(packs ? { packs } : {}),
        })
    } else {
      if (dishId === NOT_CHOSEN) return fail('Elige un plato.', 'dish')
      if (typed === null || !Number.isInteger(typed) || typed < 1 || typed > MAX_SERVINGS) {
        return fail(`Las raciones van de 1 a ${MAX_SERVINGS}.`, 'quantity')
      }
      request = () =>
        addStock(householdId, {
          kind: 'cooked',
          dishId,
          quantity: typed,
          location,
        })
    }

    setError(null)
    setSaving(true)
    const result = await request()
    setSaving(false)
    if (result.error) {
      setError({ message: result.error.message })
      return
    }
    leaving.current = true
    if (backdated && result.data) {
      const dated = await setStockOpenedOn(householdId, result.data, backdated)
      // Ya está dentro: repetir lo duplicaría. En su ficha se ve que consta abierto hoy y se corrige.
      if (dated.error) return void navigate(stockItemPath(result.data))
    }
    navigate(stockLocationPath(destination))
  }

  const back = <BackLink to={ROUTES.stock} label="Stock" />
  // Lo que pone la app (el alimento que llega de la ficha, el «1» de un paquete) no cuenta como escrito.
  const dirty = (quantity !== '' && !prefilled) || (foodId !== NOT_CHOSEN && foodId !== presetFoodId) || dishId !== NOT_CHOSEN
  const leaveGuard = <LeaveGuard when={() => (dirty || creating) && !leaving.current} question="¿Salir sin añadirlo al stock?" />
  // La región viva va siempre en primer lugar y en las dos vistas: así sigue montada y lo que aparece se anuncia.
  const live = (
    <p key="live" role="status" aria-live="polite" className="sr-only">
      {announcement}
    </p>
  )
  if (!householdId) return null
  if (!data) {
    return (
      <>
        {back}
        <PageHeader title="Añadir al stock" />
        {loadError ? <PlanLoadError message={loadError} onRetry={() => void reload()} /> : <AddStockSkeleton />}
      </>
    )
  }

  if (creating) {
    return (
      <>
        {live}
        <QuickFoodForm
          initial={quickFoodDraft({ name: creatingPrefill.name, mercadonaProduct: creatingPrefill.product ?? null, skipNameSearch: creatingPrefill.manual, location })}
          backLabel="Volver a añadir al stock"
          context="Para añadir al stock"
          busy={creatingBusy}
          error={createError}
          onSubmit={(_, input) => void handleCreateFood(input)}
          onCancel={cancelCreating}
        />
        {leaveGuard}
      </>
    )
  }

  const ownUnit = (food?.units ?? []).some((candidate) => pack && sameName(candidate.name, pack.name))
  const unitOptions = [
    { value: GRAMS, label: 'g' },
    ...(pack && !ownUnit ? [{ value: PACK, label: pack.name }] : []),
    ...(food?.units ?? []).map((candidate) => ({
      value: candidate.name,
      label: candidate.name,
    })),
  ]
  // «3 paquetes = 1080 g»: solo si la unidad elegida es el paquete y la cantidad vale.
  const typedCount = parseDecimal(quantity)
  const inPacks = pack && (unit === PACK || sameName(unit, pack.name))
  const packText = inPacks && typedCount !== null ? packEntryText(typedCount, pack) : null

  return (
    <>
      {live}
      {back}
      <PageHeader title="Añadir al stock" />
      <Card>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <Segmented label="Qué añades" showLabel options={KIND_OPTIONS} value={kind} onChange={chooseKind} />
          {kind === 'food' ? (
            <>
              <FoodSearchSelect
                label="Alimento"
                errorId={invalid('food')}
                placeholder="Elige un alimento"
                foods={foods}
                alsoLinked={[...data.foods.values()]}
                value={foodId}
                onChange={chooseFood}
                onCreate={startCreating}
              />
              {fieldError('food')}
              {presenceOnly ? (
                <p className="text-body text-muted-foreground">
                  {food.name} va a ojo: solo se apunta si hay o no hay.
                </p>
              ) : (
                <>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <Field
                        label="Cantidad"
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="Ej. 400"
                        className="tabular-nums"
                        errorId={invalid('quantity')}
                        value={quantity}
                        onChange={(event) => typeQuantity(event.target.value)}
                        // Lo prellenado queda seleccionado: escribir lo sustituye.
                        onFocus={(event) => prefilled && event.target.select()}
                        // Al salir, la cantidad corregida se aplica a los paquetes ya editados.
                        onBlur={() => hasPacks && setTotal(PACKS_KEY, boughtGrams, boughtGrams)}
                      />
                    </div>
                    <div className="w-32 shrink-0">
                      <NativeSelect label="Unidad" options={unitOptions} value={unit} onChange={chooseUnit} />
                    </div>
                  </div>
                  {packText && <p className="text-label text-muted-foreground tabular-nums">{packText}</p>}
                  {fieldError('quantity')}
                </>
              )}
            </>
          ) : (
            <>
              <SearchSelect
                label="Plato"
                errorId={invalid('dish')}
                placeholder="Elige un plato"
                options={dishChoices}
                value={dishId}
                onChange={setDishId}
              />
              {fieldError('dish')}
              <Field
                label="Raciones"
                inputMode="numeric"
                autoComplete="off"
                placeholder="Ej. 3"
                className="tabular-nums"
                errorId={invalid('quantity')}
                value={quantity}
                onChange={(event) => typeQuantity(event.target.value)}
              />
              {fieldError('quantity')}
            </>
          )}
          {!presenceOnly && (
            <>
              <Segmented
                label="Dónde"
                showLabel
                options={LOCATION_OPTIONS}
                value={location}
                onChange={(next) => {
                  setLocation(next)
                  setLocationTouched(true)
                  if (next !== location) discard(PACKS_KEY)
                }}
              />
              {hasPacks && (
                <PacksFold
                  view={packView}
                  numbers={packNumbers}
                  actions={{
                    ...packActions,
                    // Aquí el total es el campo de cantidad: deshacer también lo devuelve.
                    undo: () => {
                      const previous = undo(PACKS_KEY)
                      if (previous !== null && previous !== boughtGrams) typeQuantity(String(Math.round((previous / gramsOf(1)) * 100) / 100))
                    },
                  }}
                />
              )}
              {kind === 'food' && !isLooseFood(food) && <CheckboxRow label="Ya está abierto" checked={opened} onChange={setOpened} />}
              {kind === 'food' && !isLooseFood(food) && opened && (
                <>
                  <Field
                    label="Abierto desde"
                    type="date"
                    max={today}
                    errorId={invalid('openedOn')}
                    value={openedOn || today}
                    onChange={(event) => {
                      setOpenedOn(event.target.value)
                      setError(null)
                    }}
                  />
                  {fieldError('openedOn')}
                </>
              )}
            </>
          )}
          <StickySaveBar>
            {error && !error.field && (
              <p role="alert" className="px-1 text-body text-destructive">
                {error.message}
              </p>
            )}
            <Button type="submit" disabled={saving}>
              {saving ? 'Añadiendo…' : presenceOnly ? 'Hay en casa' : 'Añadir'}
            </Button>
          </StickySaveBar>
        </form>
      </Card>
    </>
  )
}
