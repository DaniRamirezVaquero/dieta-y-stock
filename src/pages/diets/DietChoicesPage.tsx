import { Link, useParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { Loading } from '@/components/Loading'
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
import { dietPath, planPath, ROUTES } from '@/routes/paths'
import { BatchHints } from './choices/BatchHints'
import { ChoicesFooter } from './choices/ChoicesFooter'
import { DrinkChoice } from './choices/DrinkChoice'
import { ItemGroupChoices } from './choices/ItemGroupChoices'
import { LightMealChoices } from './choices/LightMealChoices'
import { MainMealChoices } from './choices/MainMealChoices'
import { useChoicesData, useDietChoices, type ChoicesData } from './choices/useDietChoices'

type ChoicesFormProps = { householdId: string; data: ChoicesData }

function ChoicesForm({ householdId, data }: ChoicesFormProps) {
  const { diet, draft, error, edit, saved, saving, saveError, proposed, blocker, rootRef, statusRef, save } =
    useDietChoices(householdId, data)
  const thisMonday = mondayOf(todayISO())
  const startMonday = mondayOf(diet.startsOn)
  const monday = startMonday > thisMonday ? startMonday : thisMonday

  // El margen de desplazamiento evita que el pie fijo tape lo que recibe el foco.
  return (
    <div ref={rootRef} className="flex flex-col gap-2 [&_:is(input,button,a)]:scroll-mb-24">
      {lightSlots(diet).map((section) => (
        <LightMealChoices
          key={section.meal}
          meal={section.meal}
          slots={section.slots}
          draft={draft}
          error={error}
          onToggle={(optionId, selected) => edit(toggleOption(draft, optionId, selected))}
        />
      ))}
      <MainMealChoices
        dietId={diet.id}
        slots={mainSlots(diet)}
        rotationWeeks={diet.rotationWeeks}
        draft={draft}
        error={error}
        onPick={(slot, optionId) => edit(pickMainOption(draft, slot, optionId))}
      />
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
  if (!data) return <Loading />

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
