import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { LeaveGuard } from '@/components/LeaveGuard'
import { EditorSkeleton } from '@/components/screenSkeletons'
import { PageHeader } from '@/components/PageHeader'
import { StickySaveBar } from '@/components/StickySaveBar'
import { Button } from '@/components/ui/button'
import {
  deleteFood,
  emptyFoodDraft,
  fetchFood,
  foodToDraft,
  saveFood,
  validateFoodDraft,
  type FoodDraft,
  type FoodField,
} from '@/lib/foods'
import { saveGroupChange, type GroupChange } from '@/lib/foodSwaps'
import { markPresentIfStocked } from '@/lib/foodPresence'
import { focusInvalid } from '@/lib/forms'
import type { FailureDetail } from '@/lib/result'
import { ROUTES, foodPath } from '@/routes/paths'
import { FoodEaters } from '@/pages/exclusions/FoodEaters'
import { ConfirmDelete } from './ConfirmDelete'
import { FoodEquivalents } from './FoodEquivalents'
import { FoodFields } from './FoodFields'
import { foodStockCascade } from './foodStockCascade'
import type { FoodNotice } from './foodNotice'
import { SimilarFoodsNotice } from './SimilarFoodsNotice'
import { StockAtHome } from './StockAtHome'
import { useHouseholdFoods } from './useHouseholdFoods'

const LEAVE_QUESTION = '¿Salir sin guardar el alimento?'
const PRESENCE_FAILED =
  'Se ha guardado, pero no hemos podido apuntar que hay en casa. Vuelve a tocar «Guardar».'

export function FoodFormPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const { foodId } = useParams<{ foodId?: string }>()
  const navigate = useNavigate()
  // Si se llegó desde otra pantalla (p. ej. la ficha de un plato), «Atrás» y guardar vuelven allí.
  const origin = (useLocation().state as { back?: { to: string; label: string } } | null)?.back
  const backTo = origin?.to ?? ROUTES.foods
  const backLabel = origin?.label ?? 'Alimentos'
  const errorId = useId()
  const [draft, setDraft] = useState<FoodDraft | null>(foodId ? null : emptyFoodDraft())
  // Borrador tal como se abrió: si cambia, salir sin guardar pide confirmación.
  const [initial, setInitial] = useState<string | null>(() => (draft ? JSON.stringify(draft) : null))
  // Guardar y borrar navegan solos: no hay nada que confirmar.
  const leaving = useRef(false)
  const [missing, setMissing] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [error, setError] = useState<FailureDetail | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  // «Cómo se gasta» con el que se cargó: pasar a «hay / no hay» apunta lo que ya hubiera.
  const loadedMode = useRef<FoodDraft['stockMode'] | null>(null)
  const householdFoods = useHouseholdFoods()
  const [groupChange, setGroupChange] = useState<GroupChange>(null)

  useEffect(() => {
    if (!householdId || !foodId) return
    let ignore = false
    fetchFood(foodId).then(({ data, error: failure }) => {
      if (ignore) return
      setLoadFailed(failure !== null)
      if (!failure && !data) setMissing(true)
      if (data) {
        loadedMode.current = data.stockMode
        const loaded = foodToDraft(data)
        setInitial(JSON.stringify(loaded))
        setDraft(loaded)
      }
    })
    return () => {
      ignore = true
    }
  }, [householdId, foodId])

  if (!householdId) return null

  if (missing || loadFailed) {
    return (
      <>
        <BackLink to={backTo} label={backLabel} />
        <p role="alert" className="text-body text-destructive">
          {missing
            ? 'Este alimento ya no existe.'
            : 'No hemos podido cargar el alimento. Vuelve a intentarlo en un momento.'}
        </p>
      </>
    )
  }
  if (!draft) {
    return (
      <>
        <BackLink to={backTo} label={backLabel} />
        <PageHeader title={foodId ? 'Editar alimento' : 'Nuevo alimento'} />
        <EditorSkeleton />
      </>
    )
  }

  const patch = (change: Partial<FoodDraft>) => setDraft((current) => (current ? { ...current, ...change } : current))

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft || !householdId) return
    const input = validateFoodDraft(draft)
    if (input.error) {
      setError(input.error)
      focusInvalid(event.currentTarget)
      return
    }
    setSaving(true)
    const { data: savedId, error: failure } = await saveFood(householdId, input.data)
    if (failure) {
      setSaving(false)
      setError(failure)
      return
    }
    const toPresence = draft.id && draft.stockMode === 'presence' && loadedMode.current !== 'presence'
    const presence = toPresence ? await markPresentIfStocked(householdId, draft.id as string) : null
    const grouped = await saveGroupChange(householdId, draft.id ?? (savedId as string), groupChange)
    setSaving(false)
    if (grouped?.error) {
      // El alimento ya está guardado: volver a tocar «Guardar» no debe crear otro.
      setDraft({ ...draft, id: draft.id ?? (savedId as string) })
      setError(grouped.error)
      return
    }
    if (presence?.error) {
      setError({ message: PRESENCE_FAILED })
      return
    }
    backToList({ kind: draft.id ? 'edited' : 'created', id: draft.id ?? savedId, name: draft.name.trim() })
  }

  function backToList(foodNotice: FoodNotice) {
    leaving.current = true
    navigate(backTo, origin ? undefined : { state: { foodNotice } })
  }

  async function handleDelete() {
    if (!draft?.id) return
    setDeleting(true)
    const { error: failure } = await deleteFood(draft.id)
    setDeleting(false)
    if (failure) {
      setError(failure)
      return
    }
    backToList({ kind: 'deleted', id: draft.id, name: draft.name.trim() })
  }

  // El error se enlaza al campo que lo causa; sin campo, solo se anuncia junto a «Guardar».
  const invalid = (field: FoodField) => (error?.field === field ? errorId : undefined)
  const dirty = JSON.stringify(draft) !== initial || groupChange !== null

  return (
    <>
      <BackLink to={backTo} label={backLabel} />
      <PageHeader title={draft.id ? 'Editar alimento' : 'Nuevo alimento'} />
      {draft.id && <StockAtHome householdId={householdId} foodId={draft.id} />}
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <FoodFields
          draft={draft}
          householdId={householdId}
          onChange={patch}
          invalid={invalid}
          nameNotice={<SimilarFoodsNotice name={draft.name} foods={householdFoods} excludeId={draft.id} linkTo={foodPath} />}
          nameSearch={draft.id ? undefined : { foods: householdFoods, linkTo: foodPath }}
          moreExtra={draft.id ? <FoodEaters householdId={householdId} foodId={draft.id} /> : undefined}
          footer={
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
          }
        />
        <FoodEquivalents foodId={draft.id} name={draft.name} change={groupChange} onChange={setGroupChange} />
        {draft.id && (
          <ConfirmDelete
            label="Borrar alimento"
            name={draft.name}
            busy={deleting}
            onConfirm={() => void handleDelete()}
            loadCascade={() => foodStockCascade(householdId, draft.id as string)}
          />
        )}
      </form>
      <LeaveGuard when={() => dirty && !leaving.current} question={LEAVE_QUESTION} />
    </>
  )
}
