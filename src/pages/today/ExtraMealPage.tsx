import { Link, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { MealFormSkeleton } from '@/components/screenSkeletons'
import { Button } from '@/components/ui/button'
import { isValidISODate, todayInMadrid } from '@/lib/dates'
import { DAY_LOAD_FAILED } from '@/lib/today'
import { EXTRA_DATE_PARAM, EXTRA_EDIT_PARAM, scopeFrom, todayPath } from '@/routes/paths'
import { ExtraMealForm } from './ExtraMealForm'
import { useDayPortions } from './useDayPortions'
import { useMealTimes } from './useMealTimes'
import { useAppNow } from './useAppNow'

const NOT_FOUND = 'Esa comida ya no está. Puede que la hayan borrado desde otro móvil.'
const LOCKED = 'Alguien ya la ha confirmado. Deshazla desde «Hoy» antes de cambiarla.'

// «Añadir comida» y «Editar comida»: la comida puntual de un día. `?fecha=` el día, `?editar=<id>` la que se edita y
// `?vista=` la vista de «Hoy» a la que se vuelve.
export function ExtraMealPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? (auth.membership?.householdId ?? null) : null
  const userId = auth.status === 'signedIn' ? auth.session.user.id : null
  const [params] = useSearchParams()
  const today = todayInMadrid(useAppNow())
  const requested = params.get(EXTRA_DATE_PARAM) ?? ''
  const date = isValidISODate(requested) ? requested : today
  const editId = params.get(EXTRA_EDIT_PARAM)
  const scope = scopeFrom(params)
  const day = useDayPortions(householdId, date)
  const { times, loaded } = useMealTimes(householdId, userId)
  const back = todayPath(date, today, undefined, scope)

  if (day.status === 'loading' || !householdId || !loaded) {
    return (
      <>
        <BackLink to={back} label="Hoy" />
        <MealFormSkeleton />
      </>
    )
  }
  if (day.status === 'failed') {
    return (
      <>
        <BackLink to={back} label="Hoy" />
        <p role="alert" className="text-body text-destructive">
          {DAY_LOAD_FAILED}
        </p>
        <Button type="button" variant="outline" className="self-start" onClick={day.reload}>
          Reintentar
        </Button>
      </>
    )
  }

  const editing = editId ? (day.extraMeals?.find((extra) => extra.id === editId) ?? null) : null
  const blocked = editId && (!editing ? NOT_FOUND : editing.people.some((person) => person.confirmedAt !== null) ? LOCKED : null)
  if (blocked) {
    return (
      <>
        <BackLink to={back} label="Hoy" />
        <p role="alert" className="text-body text-muted-foreground">
          {blocked}
        </p>
        <Button asChild variant="outline" className="self-start">
          <Link to={back}>Volver a Hoy</Link>
        </Button>
      </>
    )
  }
  return (
    <ExtraMealForm
      // Otra comida, otro formulario: no hereda lo escrito.
      key={`${date}|${editId ?? ''}`}
      householdId={householdId}
      day={day}
      date={date}
      editing={editing}
      userId={userId}
      times={times}
      scope={scope}
    />
  )
}
