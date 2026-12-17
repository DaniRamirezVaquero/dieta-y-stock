import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { FloatingNotice } from '@/components/FloatingNotice'
import { Loading } from '@/components/Loading'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { formatDay, todayISO } from '@/lib/dates'
import { MEAL_LABEL, type RotationWeek } from '@/lib/dietLabels'
import { deleteDiet, dietTimeline, fetchDiet, fetchDiets, rotationWeekOn, type Diet } from '@/lib/diets'
import { dietChoicesPath, ROUTES } from '@/routes/paths'
import { ConfirmDelete } from '../catalog/ConfirmDelete'
import { DietSchedule } from './DietSchedule'
import { FoodSearch } from './FoodSearch'
import { useCopyDay } from './useCopyDay'

const LOAD_ERROR = 'No hemos podido cargar la dieta. Vuelve a intentarlo en un momento.'
const GONE = 'Esta dieta ya no existe.'

export function DietDetailPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const { dietId } = useParams<{ dietId: string }>()
  const navigate = useNavigate()
  const [diet, setDiet] = useState<Diet | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [currentWeek, setCurrentWeek] = useState<RotationWeek | null>(null)
  const copyNotice = useRef<HTMLDivElement>(null)
  const copy = useCopyDay({ householdId, diet, onReload: setDiet, notice: copyNotice })

  useEffect(() => {
    if (!householdId || !dietId) return
    let ignore = false
    fetchDiet(dietId).then(({ data, error }) => {
      if (ignore) return
      if (error) setLoadError(LOAD_ERROR)
      else if (!data) setLoadError(GONE)
      else {
        setDiet(data)
        // «Esta semana» solo en la dieta vigente; si la lista no carga, simplemente no se marca.
        fetchDiets(householdId).then(({ data: diets }) => {
          if (ignore || !diets) return
          const today = todayISO()
          const entry = dietTimeline(diets, today).find((candidate) => candidate.diet.id === data.id)
          setCurrentWeek(entry?.status === 'current' ? rotationWeekOn(data, today) : null)
        })
      }
    })
    return () => {
      ignore = true
    }
  }, [householdId, dietId])

  if (!householdId) return null

  if (loadError) {
    return (
      <>
        <BackLink to={ROUTES.diets} label="Dietas" />
        <p role="alert" className="text-body text-destructive">
          {loadError}
        </p>
      </>
    )
  }
  if (!diet) return <Loading />

  async function handleDelete() {
    if (!diet) return
    setDeleting(true)
    const { error } = await deleteDiet(diet.id)
    setDeleting(false)
    if (error) {
      setDeleteError(error.message)
      return
    }
    navigate(ROUTES.diets)
  }

  const weeks = diet.rotationWeeks === 1 ? '1 semana' : `${diet.rotationWeeks} semanas`
  return (
    <>
      <BackLink to={ROUTES.diets} label="Dietas" />
      <PageHeader
        title={diet.name}
        subtitle={`Desde ${formatDay(diet.startsOn)} (${MEAL_LABEL[diet.firstMeal].toLowerCase()}) · ${weeks}`}
      />
      <Button asChild variant="outline" className="mb-4 w-full">
        <Link to={dietChoicesPath(diet.id)}>Elegir opciones</Link>
      </Button>
      <FoodSearch diet={diet} householdId={householdId} />
      <DietSchedule diet={diet} currentWeek={currentWeek} copy={copy} />
      <div className="flex flex-col gap-2 pt-4">
        {deleteError && (
          <p role="alert" className="text-body text-destructive">
            {deleteError}
          </p>
        )}
        <ConfirmDelete label="Borrar dieta" name={diet.name} busy={deleting} onConfirm={() => void handleDelete()} />
      </div>
      <FloatingNotice ref={copyNotice} message={copy.message} onDismiss={copy.dismiss} className="mt-2" />
    </>
  )
}
