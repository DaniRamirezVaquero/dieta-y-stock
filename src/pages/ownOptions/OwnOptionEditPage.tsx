import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { OwnOptionFormSkeleton } from '@/components/screenSkeletons'
import { Button } from '@/components/ui/button'
import { MEAL_LABEL, type MealType } from '@/lib/dietLabels'
import {
  createOwnOption,
  deleteOwnOption,
  duplicateOf,
  fetchOwnOptions,
  ownOptionDraft,
  updateOwnOption,
  type OwnOption,
  type OwnOptionInput,
} from '@/lib/ownOption'
import { OwnOptionForm } from '@/pages/plan/OwnOptionForm'
import { ownOptionPath, ROUTES } from '@/routes/paths'
import { OwnDeleteConfirm } from './OwnDeleteConfirm'

const LOAD_ERROR = 'No hemos podido cargar la opción. Vuelve a intentarlo en un momento.'
const GONE = 'Esta opción ya no existe.'

type EditorProps = { householdId: string; option: OwnOption | null }

// El formulario de opciones de «Plan», fuera de un día: crea o edita la opción de la casa.
function Editor({ householdId, option }: EditorProps) {
  const navigate = useNavigate()
  const [meal, setMeal] = useState<MealType>(option?.meal ?? 'breakfast')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [duplicateId, setDuplicateId] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  // Las filas de lo que ya lleva (si se edita) se numeran aparte de las que se añadan.
  const [initial] = useState(() => {
    let next = 0
    return option ? ownOptionDraft(option, () => `e${next++}`) : undefined
  })

  const save = async (input: OwnOptionInput) => {
    if (saving) return
    setSaving(true)
    setError(null)
    setDuplicateId(null)
    // El formulario no tiene descripción: al editar se conserva la que ya tenía.
    const body = { name: input.name, description: option ? (option.description ?? undefined) : input.description, items: input.items, lightDinner: input.lightDinner }
    const result = option
      ? await updateOwnOption(householdId, option.id, body)
      : await createOwnOption(householdId, meal, body)
    if (result.error) {
      setSaving(false)
      setError(result.error.message)
      setDuplicateId(duplicateOf(result))
      return
    }
    navigate(ROUTES.ownOptions)
  }

  const remove = async () => {
    if (!option) return
    setDeleting(true)
    setDeleteError(null)
    const result = await deleteOwnOption(householdId, option.id)
    if (result.error) {
      setDeleting(false)
      setDeleteError(result.error.message)
      return
    }
    navigate(ROUTES.ownOptions)
  }

  return (
    <OwnOptionForm
      householdId={householdId}
      meal={meal}
      title={option ? 'Editar opción' : 'Nueva opción propia'}
      subtitle={option ? `${MEAL_LABEL[meal]} · propia de la casa` : 'De la casa, en todas las dietas'}
      backLabel="Opciones propias"
      submitLabel={option ? 'Guardar cambios' : 'Añadir opción'}
      savingLabel={option ? 'Guardando…' : 'Añadiendo…'}
      note={
        option
          ? 'Los cambios valen en todas las dietas donde sale. Lo ya comido y lo confirmado se queda como está.'
          : 'Se guarda para la casa: saldrá en esta comida en todas las dietas.'
      }
      initial={initial}
      ownId={option?.id}
      onMealChange={option ? undefined : setMeal}
      saving={saving}
      error={error}
      duplicateId={duplicateId}
      cancelButton
      onCancel={() => navigate(ROUTES.ownOptions)}
      onSave={(input) => void save(input)}
      onEditExisting={(existing) => navigate(ownOptionPath(existing.id))}
      footer={
        option &&
        (asking ? (
          <OwnDeleteConfirm
            name={option.name}
            meal={option.meal}
            busy={deleting}
            error={deleteError}
            onConfirm={() => void remove()}
            onCancel={() => setAsking(false)}
          />
        ) : (
          <Button type="button" variant="destructive" className="mt-2" onClick={() => setAsking(true)}>
            Borrar opción
          </Button>
        ))
      }
    />
  )
}

// Más › Opciones propias › nueva o editar (`/mas/opciones-propias/nueva`, `/mas/opciones-propias/:ownId`).
export function OwnOptionEditPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const { ownId } = useParams<{ ownId?: string }>()
  const [option, setOption] = useState<OwnOption | null>(null)
  const [loaded, setLoaded] = useState<string | null>(null)
  const [failure, setFailure] = useState<{ id: string; message: string } | null>(null)
  const loadError = failure && failure.id === ownId ? failure.message : null

  useEffect(() => {
    if (!householdId || !ownId) return
    let ignore = false
    fetchOwnOptions(householdId).then(({ data }) => {
      if (ignore) return
      if (!data) return setFailure({ id: ownId, message: LOAD_ERROR })
      const found = data.find((candidate) => candidate.id === ownId) ?? null
      setOption(found)
      if (!found) setFailure({ id: ownId, message: GONE })
      setLoaded(ownId)
    })
    return () => {
      ignore = true
    }
  }, [householdId, ownId])

  if (!householdId) return null
  if (!ownId) return <Editor key="new" householdId={householdId} option={null} />
  if (loadError) {
    return (
      <>
        <BackLink to={ROUTES.ownOptions} label="Opciones propias" />
        <p role="alert" className="text-body text-destructive">
          {loadError}
        </p>
      </>
    )
  }
  if (!option || loaded !== ownId || option.id !== ownId) {
    return (
      <>
        <BackLink to={ROUTES.ownOptions} label="Opciones propias" />
        <OwnOptionFormSkeleton />
      </>
    )
  }
  return <Editor key={option.id} householdId={householdId} option={option} />
}
