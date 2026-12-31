import { Fragment, useEffect } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { DietChoicesSkeleton } from '@/components/screenSkeletons'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { mondayOf, todayISO } from '@/lib/dates'
import {
  groupChoices,
  hasBreakfast,
  lightSlots,
  mainSlots,
  pickItem,
  pickMainOption,
  toggleOption,
} from '@/lib/dietChoices'
import { matchSummary } from '@/lib/dietChoicesMatch'
import { MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import { LIGHT_MEALS } from '@/lib/dietOptions'
import { rotationWeekOn } from '@/lib/diets'
import { usePersistedState } from '@/lib/usePersistedState'
import { dietPath, planPath, ROUTES } from '@/routes/paths'
import { BatchHints } from './choices/BatchHints'
import { ChoicesFooter } from './choices/ChoicesFooter'
import { DrinkChoice } from './choices/DrinkChoice'
import { ItemGroupChoices } from './choices/ItemGroupChoices'
import { LightMealChoices } from './choices/LightMealChoices'
import { MatchNotice } from './choices/MatchNotice'
import { MainMealChoices } from './choices/MainMealChoices'
import { OwnArrivedNote, OwnWaitingNote } from './choices/OwnNotes'
import { planMarks } from './choices/planMarks'
import { cameFromImport, DIET_SAVED } from './dietArrival'
import { useChoicesData, useDietChoices, type ChoicesData } from './choices/useDietChoices'

type ChoicesFormProps = { householdId: string; data: ChoicesData }

function ChoicesForm({ householdId, data }: ChoicesFormProps) {
  const { diet, draft, error, edit, saved, saving, saveError, proposed, blocker, rootRef, statusRef, match, planSlots, base, save } =
    useDietChoices(householdId, data)
  // Al acabar la importación se vuelve a la ficha, donde «Dieta guardada» lleva a la compra.
  const fromImport = cameFromImport(useLocation().state)
  const navigate = useNavigate()
  useEffect(() => {
    // Con una salida pedida mientras se guardaba (`blocked`/`proceeding`), manda esa.
    if (saved && fromImport && blocker.state === 'unblocked') navigate(dietPath(diet.id), { replace: true, state: DIET_SAVED })
  }, [saved, fromImport, blocker.state, navigate, diet.id])
  const plan = planMarks(diet, draft, base, planSlots, data.planned)
  const thisMonday = mondayOf(todayISO())
  const startMonday = mondayOf(diet.startsOn)
  const monday = startMonday > thisMonday ? startMonday : thisMonday
  // Las propias de la casa que lleva esta dieta (una vez por dieta se dice que han venido) y las de comidas que no tiene.
  const arrived = new Set(
    diet.slots.flatMap((slot) => slot.allOptions.flatMap((option) => (option.ownOptionId && !option.archived ? [option.ownOptionId] : []))),
  ).size
  const [arrivedSeen, setArrivedSeen] = usePersistedState(`diets:choices:${diet.id}:own-arrived`, false, {
    storage: 'local',
    parse: (raw) => (typeof raw === 'boolean' ? raw : undefined),
  })
  // Al guardar, ya las han visto: no se vuelve a decir.
  useEffect(() => {
    if (saved) setArrivedSeen(true)
  }, [saved, setArrivedSeen])
  const waiting = (meal: MealType) => {
    const count = data.own.filter((option) => option.meal === meal).length
    const has = diet.slots.some((slot) => slot.meal === meal && !slot.isFree)
    return count > 0 && !has ? count : 0
  }
  const lights = lightSlots(diet)

  // El margen de desplazamiento evita que el pie fijo tape lo que recibe el foco.
  return (
    <div ref={rootRef} className="flex flex-col gap-2 [&_:is(input,button,a)]:scroll-mb-24">
      {match && <MatchNotice summary={matchSummary(match, diet, draft)} />}
      {arrived > 0 && !arrivedSeen && <OwnArrivedNote count={arrived} />}
      {MEAL_ORDER.filter((meal) => LIGHT_MEALS.includes(meal)).map((meal) => {
        const section = lights.find((candidate) => candidate.meal === meal)
        const pending = waiting(meal)
        return (
          <Fragment key={meal}>
            {section && (
              <LightMealChoices
                meal={section.meal}
                slots={section.slots}
                draft={draft}
                error={error}
                match={match}
                plan={plan}
                onToggle={(optionId, selected) => edit(toggleOption(draft, optionId, selected))}
              />
            )}
            {pending > 0 && <OwnWaitingNote meal={meal} count={pending} />}
          </Fragment>
        )
      })}
      <MainMealChoices
        dietId={diet.id}
        slots={mainSlots(diet)}
        rotationWeeks={diet.rotationWeeks}
        draft={draft}
        error={error}
        match={match}
        plan={plan}
        currentWeek={rotationWeekOn(diet, todayISO())}
        onPick={(slot, optionId) => edit(pickMainOption(draft, slot, optionId))}
        onToggle={(optionId, selected) => edit(toggleOption(draft, optionId, selected))}
      />
      {MEAL_ORDER.filter((meal) => !LIGHT_MEALS.includes(meal) && waiting(meal) > 0).map((meal) => (
        <OwnWaitingNote key={meal} meal={meal} count={waiting(meal)} />
      ))}
      <ItemGroupChoices
        groups={groupChoices(diet, draft)}
        draft={draft}
        onPick={(optionId, group, itemId) => edit(pickItem(draft, optionId, group, itemId))}
      />
      {hasBreakfast(diet) && (
        <DrinkChoice
          foods={data.foods}
          drink={draft.drink}
          proposed={proposed}
          error={error}
          onChange={(drink) => edit({ ...draft, drink })}
        />
      )}
      <p
        ref={statusRef}
        role="status"
        tabIndex={-1}
        className="mt-3 scroll-mt-4 rounded-card bg-card p-3 text-body font-[650] shadow-recipiente focus:outline-none empty:hidden dark:ring-1 dark:ring-border"
      >
        {saved ? 'Opciones guardadas.' : null}
      </p>
      {saved ? (
        <div className="flex flex-col gap-2">
          <BatchHints householdId={householdId} monday={monday} />
          <Button asChild variant="outline">
            <Link to={planPath(monday)}>Ir al plan</Link>
          </Button>
          <Button asChild variant="ghost">
            <Link to={dietPath(diet.id)}>Volver a la dieta</Link>
          </Button>
        </div>
      ) : (
        <ChoicesFooter blocker={blocker} saving={saving} error={saveError} onSave={() => void save()} />
      )}
    </div>
  )
}

// «Elige tus opciones»: qué se come de verdad de cada dieta. Se guarda todo de una vez.
export function DietChoicesPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const { dietId } = useParams<{ dietId: string }>()
  const { data, loadError } = useChoicesData(householdId, dietId)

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
  if (!data) {
    return (
      <>
        <BackLink to={ROUTES.diets} label="Dietas" />
        <PageHeader title="Elige tus opciones" />
        <DietChoicesSkeleton />
      </>
    )
  }

  return (
    <>
      <BackLink to={dietPath(data.diet.id)} label={data.diet.name} />
      <PageHeader title="Elige tus opciones" subtitle={data.diet.name} />
      <p className="text-body text-muted-foreground">
        Marca lo que vais a comer de verdad. La compra, «Hoy» y el plan salen de aquí.
      </p>
      <ChoicesForm key={data.diet.id} householdId={householdId} data={data} />
    </>
  )
}
