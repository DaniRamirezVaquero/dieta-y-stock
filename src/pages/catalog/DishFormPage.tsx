import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { EditorSkeleton } from '@/components/screenSkeletons'
import { PageHeader } from '@/components/PageHeader'
import { deleteDish, dishToDraft, emptyDishDraft, fetchDish, saveDish, validateDishDraft, type DishDraft } from '@/lib/dishes'
import { fetchFoods, type Food } from '@/lib/foods'
import { focusInvalid } from '@/lib/forms'
import type { FailureDetail } from '@/lib/result'
import { ROUTES, dishPath } from '@/routes/paths'
import { ConfirmDelete } from './ConfirmDelete'
import { dishStockCascade } from './foodStockCascade'
import { DishEditor } from './DishEditor'

const LOAD_ERROR = 'No hemos podido cargar el plato. Vuelve a intentarlo en un momento.'

export function DishFormPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const { dishId } = useParams<{ dishId?: string }>()
  const navigate = useNavigate()
  const [foods, setFoods] = useState<Food[] | null>(null)
  const [draft, setDraft] = useState<DishDraft | null>(dishId ? null : emptyDishDraft())
  const [loadError, setLoadError] = useState<string | null>(null)
  const [error, setError] = useState<FailureDetail | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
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
  if (!draft || !foods) {
    return (
      <>
        <BackLink to={ROUTES.dishes} label="Platos" />
        <PageHeader title={dishId ? 'Editar plato' : 'Nuevo plato'} />
        <EditorSkeleton />
      </>
    )
  }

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
    navigate(draft.id ? dishPath(draft.id) : ROUTES.dishes)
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

  return (
    <DishEditor
      householdId={householdId}
      foods={foods}
      onFoodAdded={addFood}
      draft={draft}
      setDraft={(update) => setDraft((current) => current && update(current))}
      top={
        <>
          <BackLink to={draft.id ? dishPath(draft.id) : ROUTES.dishes} label={draft.id ? draft.name : 'Platos'} />
          <PageHeader title={draft.id ? 'Editar plato' : 'Nuevo plato'} />
        </>
      }
      error={error}
      saving={saving}
      submitLabel="Guardar"
      savingLabel="Guardando…"
      onSubmit={handleSubmit}
      after={
        draft.id && (
          <ConfirmDelete
            label="Borrar plato"
            name={draft.name}
            busy={deleting}
            loadCascade={() => dishStockCascade(householdId, draft.id as string)}
            onConfirm={() => void handleDelete()}
          />
        )
      }
    />
  )
}
