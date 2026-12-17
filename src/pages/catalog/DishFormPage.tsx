import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { Loading } from '@/components/Loading'
import { PageHeader } from '@/components/PageHeader'
import { SEARCH_SELECT_TRIGGER } from '@/components/SearchSelect'
import { StickySaveBar } from '@/components/StickySaveBar'
import { Button } from '@/components/ui/button'
import { categoryForRole } from '@/lib/catalogLabels'
import {
  deleteDish,
  dishToDraft,
  emptyDishDraft,
  fetchDish,
  saveDish,
  validateDishDraft,
  withFoodRangeUnit,
  type DishDraft,
  type DishField,
} from '@/lib/dishes'
import {
  createFood,
  fetchFoods,
  pendingFoodId,
  quickFoodDraft,
  recoverPendingFood,
  toPendingFood,
  type Food,
  type FoodDraft,
  type PendingFood,
  type SaveFoodInput,
} from '@/lib/foods'
import { focusInvalid } from '@/lib/forms'
import type { FailureDetail } from '@/lib/result'
import { ROUTES } from '@/routes/paths'
import { ConfirmDelete } from './ConfirmDelete'
import { DishFields } from './DishFields'
import type { FoodPrefill } from '@/lib/productDraft'
import { QuickFoodForm } from './QuickFoodForm'

const LOAD_ERROR = 'No hemos podido cargar el plato. Vuelve a intentarlo en un momento.'

export function DishFormPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const { dishId } = useParams<{ dishId?: string }>()
  const navigate = useNavigate()
  const errorId = useId()
  const [foods, setFoods] = useState<Food[] | null>(null)
  const [draft, setDraft] = useState<DishDraft | null>(dishId ? null : emptyDishDraft())
  const [loadError, setLoadError] = useState<string | null>(null)
  const [error, setError] = useState<FailureDetail | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  // Ingrediente para el que se está creando un alimento (sub-vista); el borrador del plato sigue en `draft`.
  const [creatingFor, setCreatingFor] = useState<string | null>(null)
  const [creatingPrefill, setCreatingPrefill] = useState<FoodPrefill>({ name: '' })
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<FailureDetail | null>(null)
  // Alimento ya guardado cuya lectura falló (ligado a su ingrediente y a lo guardado): reintentar no lo vuelve a crear.
  const [pendingFood, setPendingFood] = useState<PendingFood | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const focusAfterReturn = useRef<string | null>(null)
  useEffect(() => {
    const key = focusAfterReturn.current
    if (key === null || creatingFor !== null) return
    const row = document.querySelector(`[data-ingredient="${key}"]`)
    if (!row) return
    focusAfterReturn.current = null
    row.scrollIntoView({ block: 'center' })
    row.querySelector<HTMLElement>(SEARCH_SELECT_TRIGGER)?.focus({ preventScroll: true })
  })

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    Promise.all([fetchFoods(householdId), dishId ? fetchDish(dishId) : Promise.resolve(null)]).then(([foodsResult, dishResult]) => {
      if (ignore) return
      if (!foodsResult.data) {
        setLoadError(LOAD_ERROR)
        return
      }
      setFoods(foodsResult.data)
      if (!dishResult) return
      if (dishResult.error) setLoadError(LOAD_ERROR)
      else if (!dishResult.data) setLoadError('Este plato ya no existe.')
      else setDraft(dishToDraft(dishResult.data, foodsResult.data))
    })
    return () => {
      ignore = true
    }
  }, [householdId, dishId])

  if (!householdId) return null

  if (loadError) {
    return (
      <>
        <BackLink to={ROUTES.dishes} label="Platos" />
        <p role="alert" className="text-body text-destructive">
          {loadError}
        </p>
      </>
    )
  }
  if (!draft || !foods) return <Loading />

  const patch = (change: Partial<DishDraft>) => setDraft((current) => (current ? { ...current, ...change } : current))

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft || !householdId) return
    const input = validateDishDraft(draft)
    if (input.error) {
      setError(input.error)
      focusInvalid(event.currentTarget)
      return
    }
    setSaving(true)
    const { error: failure } = await saveDish(householdId, input.data)
    setSaving(false)
    if (failure) {
      setError(failure)
      return
    }
    navigate(ROUTES.dishes)
  }

  async function handleDelete() {
    if (!draft?.id) return
    setDeleting(true)
    const { error: failure } = await deleteDish(draft.id)
    setDeleting(false)
    if (failure) {
      setError(failure)
      return
    }
    navigate(ROUTES.dishes)
  }

  const addFood = (food: Food) =>
    setFoods((current) =>
      current && !current.some((candidate) => candidate.id === food.id)
        ? [...current, food].sort((a, b) => a.name.localeCompare(b.name, 'es'))
        : current,
    )

  // Foco en el desplegable «Alimento» del ingrediente de origen: se pide aquí y se cumple en el efecto, ya pintado el plato.
  const focusFoodSelect = (key: string) => {
    focusAfterReturn.current = key
  }

  const startCreating = (key: string, prefill: FoodPrefill) => {
    setCreatingPrefill(prefill)
    setCreateError(null)
    setPendingFood(null)
    setCreatingFor(key)
  }

  // Al cancelar con un alimento ya guardado (falló la lectura), se intenta traer a la lista para no perderlo.
  function cancelCreating() {
    const key = creatingFor
    const pending = pendingFood
    setPendingFood(null)
    setCreatingFor(null)
    if (key) focusFoodSelect(key)
    void recoverPendingFood(pending).then((food) => food && addFood(food))
  }

  async function handleCreateFood(_: FoodDraft, input: SaveFoodInput) {
    if (!householdId || !creatingFor) return
    const key = creatingFor
    setCreating(true)
    const created = await createFood(householdId, input, pendingFoodId(pendingFood, key, input))
    setCreating(false)
    setPendingFood(toPendingFood(key, input, created.savedId))
    if (created.error || !created.food) {
      setCreateError(created.error)
      return
    }
    const food = created.food
    setPendingFood(null)
    addFood(food)
    setAnnouncement(`Alimento «${food.name}» creado y elegido.`)
    setDraft((current) =>
      current && {
        ...current,
        ingredients: current.ingredients.map((item) =>
          item.key === key ? withFoodRangeUnit({ ...item, foodId: food.id, unitId: '', rangeUnit: null }, food) : item,
        ),
      },
    )
    setCreatingFor(null)
    focusFoodSelect(key)
  }

  // La región viva va siempre en primer lugar y en las dos vistas: así sigue montada y lo que aparece se anuncia.
  const live = (
    <p key="live" role="status" aria-live="polite" className="sr-only">
      {announcement}
    </p>
  )

  const creatingIngredient = draft.ingredients.find((item) => item.key === creatingFor)
  if (creatingFor && creatingIngredient) {
    return (
      <>
        {live}
        <QuickFoodForm
          initial={quickFoodDraft({ name: creatingPrefill.name, mercadonaProduct: creatingPrefill.product ?? null, category: categoryForRole(creatingIngredient.role) })}
          backLabel="Volver al plato"
          context={draft.name.trim() ? `Para «${draft.name.trim()}»` : 'Para el plato nuevo'}
          busy={creating}
          error={createError}
          onSubmit={(d, input) => void handleCreateFood(d, input)}
          onCancel={cancelCreating}
        />
      </>
    )
  }

  // El error se enlaza al campo que lo causa; sin campo, solo se anuncia junto a «Guardar».
  const invalid = (field: DishField) => (error?.field === field ? errorId : undefined)

  return (
    <>
      {live}
      <BackLink to={ROUTES.dishes} label="Platos" />
      <PageHeader title={draft.id ? 'Editar plato' : 'Nuevo plato'} />
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <DishFields draft={draft} foods={foods} onChange={patch} invalid={invalid} onCreateFood={startCreating} />
        <StickySaveBar>
          {error && (
            <p id={errorId} role="alert" className="px-1 text-body text-destructive">
              {error.message}
            </p>
          )}
          <Button type="submit" disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar'}
          </Button>
        </StickySaveBar>
        {draft.id && (
          <ConfirmDelete label="Borrar plato" name={draft.name} busy={deleting} onConfirm={() => void handleDelete()} />
        )}
      </form>
    </>
  )
}
