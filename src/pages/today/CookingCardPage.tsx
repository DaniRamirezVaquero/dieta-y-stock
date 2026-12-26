import { useState } from 'react'
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { Field } from '@/components/Field'
import { CookingCardSkeleton } from '@/components/screenSkeletons'
import { PageHeader } from '@/components/PageHeader'
import { PersonDot } from '@/components/PersonDot'
import { ShownQuantityText } from '@/components/ShownQuantityText'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { buildCookingCard, potGrams, type CookingCard } from '@/lib/cookingCard'
import { isValidISODate, todayISO } from '@/lib/dates'
import { mealUsage } from '@/lib/mealConsumption'
import { formatDecimal, parseDecimal } from '@/lib/decimal'
import { cn } from '@/lib/utils'
import { MEAL_LABEL, MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import type { MenuEntry } from '@/lib/dayMenu'
import type { DayPortions } from '@/lib/dayPortions'
import { mealGroups, personEntry } from '@/lib/dayView'
import { stockNotices } from '@/lib/stockView'
import { editDishPath, foodPath, ROUTES, DAY_PARAM, scopeFrom, withScope } from '@/routes/paths'
import { StockNotices } from './StockNotices'
import type { DayPerson, DayState } from './useDayPortions'
import { useDayPortions } from './useDayPortions'
import { cookChanges, cookNotices, personCells, type CookChanges } from './cookingChanges'

const DAY_FORMAT = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'short' })
const LOAD_FAILED = 'No se ha podido cargar la ficha. Inténtalo de nuevo.'
const NO_RECIPE = 'Esta comida no tiene receta.'
const NO_TARGETS = 'Falta el perfil o una medida de alguien para calcular las cantidades.'
const POT_DINERS = 2

// Vuelve a «Hoy» en ese día y con la vista desde la que se abrió la ficha.
function useTodayLink(date: string): string {
  const [params] = useSearchParams()
  return `${ROUTES.today}?${withScope(new URLSearchParams({ [DAY_PARAM]: date }), scopeFrom(params))}`
}
const dayText = (date: string) => DAY_FORMAT.format(new Date(`${date}T12:00:00`)).replace(/[.,]/g, '')

type PotProps = { share: Array<{ userId: string; pct: number }>; people: DayPerson[] }

// Reparto de la olla: el porcentaje de cada uno y, escribiendo el peso, los gramos que le tocan.
function PotCard({ share, people, apart }: PotProps & { apart: boolean }) {
  const [weight, setWeight] = useState('')
  const total = parseDecimal(weight)
  const grams = total !== null && total > 0 ? potGrams(total, share) : null
  const personOf = (userId: string) => people.find((item) => item.member.userId === userId) as DayPerson

  return (
    <Card>
      <CardTitle>Reparto de la olla</CardTitle>
      <p className="text-label font-normal text-muted-foreground">
        Reparto según lo que come cada uno{apart ? ', sin contar lo que va aparte' : ''}.
      </p>
      <Field
        label="Peso de la comida cocinada, sin la olla (g)"
        placeholder="Ej. 1850"
        inputMode="decimal"
        autoComplete="off"
        className="tabular-nums"
        value={weight}
        onChange={(event) => setWeight(event.target.value)}
      />
      <ul className="flex flex-col gap-2">
        {share.map((item, index) => {
          const { member, person } = personOf(item.userId)
          return (
            <li key={item.userId} className="flex min-h-11 items-center justify-between gap-2">
              <PersonDot name={member.displayName} person={person} />
              <span className="text-quantity tabular-nums">
                {item.pct}
                <small className="text-label font-normal text-muted-foreground"> %</small>
                {grams && (
                  <span className="ml-3">
                    {formatDecimal(grams[index].grams, 0)}
                    <small className="text-label font-normal text-muted-foreground"> g</small>
                  </span>
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

type Cook = DayPerson & { portions: DayPortions }
type Recipe = { optionId: string; card: CookingCard; cooks: Cook[]; changes: CookChanges[] }

// Ingredientes, pasos y reparto de la olla de una opción, para quienes la comen.
function RecipeCards({ recipe }: { recipe: Recipe }) {
  const { card, cooks, changes } = recipe
  const notices = cookNotices(changes)
  const location = useLocation()
  // «Atrás» en la ficha del alimento vuelve aquí.
  const backState = { back: { to: `${location.pathname}${location.search}`, label: 'Ficha' } }
  return (
    <>
      {notices.map((notice) => (
        <div
          key={notice.key}
          role="note"
          className={cn('flex flex-col gap-0.5 rounded-card px-3 py-2.5', notice.warning ? 'bg-warning-soft text-warning-foreground' : 'bg-secondary')}
        >
          <p className="text-body font-[650] break-words">{notice.title}</p>
          <p className="text-label font-normal break-words">{notice.text}</p>
        </div>
      ))}
      <Card>
        <CardTitle>Ingredientes</CardTitle>
        <ul className="flex flex-col gap-2.5">
          {card.lines.map((line) => (
            <li key={line.key} className="flex flex-col gap-1">
              <p className="flex items-baseline justify-between gap-2">
                <Link
                  to={foodPath(line.foodId)}
                  state={backState}
                  className="text-body underline decoration-muted-foreground/40 underline-offset-4"
                >
                  {line.name}
                </Link>
                <span className="text-body font-[650] tabular-nums">
                  <ShownQuantityText quantity={line.total} />
                  {line.note === 'batch' && <small className="text-label font-normal text-muted-foreground"> (para varios días)</small>}
                </span>
              </p>
              {line.perPerson && (
                <p className="flex flex-wrap gap-x-3 gap-y-1 text-label font-normal tabular-nums text-muted-foreground">
                  {personCells(line, changes).map((item) => {
                    const { member, person } = cooks.find((cook) => cook.member.userId === item.userId) as DayPerson
                    return (
                      <span key={item.userId} className="inline-flex flex-wrap items-center gap-1.5">
                        <PersonDot name={member.displayName} person={person} />{' '}
                        {item.quantity ? <ShownQuantityText quantity={item.quantity} align="start" /> : (item.note ?? '–')}
                        {item.replaces && <span>, en vez de {item.replaces}</span>}
                      </span>
                    )
                  })}
                </p>
              )}
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <CardTitle>Pasos</CardTitle>
        {card.steps.map((group) => (
          <div key={group.dish} className="flex flex-col gap-1.5">
            {card.steps.length > 1 && <p className="text-label">{group.dish}</p>}
            {group.steps.length > 0 ? (
              <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-body">
                {group.steps.map((step, index) => (
                  <li key={index}>{step}</li>
                ))}
              </ol>
            ) : (
              <p className="text-body text-muted-foreground">
                Este plato no tiene pasos.{' '}
                <Link to={editDishPath(group.dishId)} className="inline-flex min-h-11 items-center underline">
                  Añadir pasos al plato
                </Link>
              </p>
            )}
          </div>
        ))}
      </Card>
      {cooks.length >= POT_DINERS && <PotCard share={card.potShare} people={cooks} apart={notices.length > 0} />}
    </>
  )
}

type ContentProps = { day: Extract<DayState, { status: 'ready' }>; date: string; meal: MealType }

function CookingCardContent({ day, date, meal }: ContentProps) {
  const back = useTodayLink(date)
  const entry = day.menu.find((candidate) => candidate.meal === meal)
  const hasRecipe = (option: MenuEntry['option']) => option?.items.some((item) => item.dishId !== null) ?? false
  // Una ficha por opción con receta. Quien come fuera en esta comida no cuenta para la olla.
  const recipes = mealGroups(day, meal)
    .filter((group) => hasRecipe(group.entry.option))
    .flatMap((group): Recipe[] => {
      const cooks = group.people.filter((item): item is Cook => item.portions !== null)
      if (cooks.length === 0) return []
      const entries = cooks.map((cook) => personEntry(group.entry, cook, day.catalog))
      const card = buildCookingCard(group.entry, cooks.map((item) => item.portions), day.catalog, entries)
      return [{ optionId: group.entry.option?.id ?? '', card, cooks, changes: cookChanges(cooks, entries, day.catalog) }]
    })
  // Con todos fuera sigue habiendo receta (la de lo que comería cada uno): lo que falta son cantidades para alguien.
  const atHome = mealGroups(day, meal)
  const known = atHome.length > 0 ? atHome : mealGroups(day, meal, day.people.map((item) => item.member.userId))
  const options = known.length > 0 ? known.map((group) => group.entry.option) : [entry?.option ?? null]
  const hasDish = options.some(hasRecipe)

  if (!entry || !hasDish || recipes.length === 0) {
    return (
      <>
        <BackLink to={back} label="Hoy" />
        <p className="text-body text-muted-foreground">{!entry || !hasDish ? NO_RECIPE : NO_TARGETS}</p>
      </>
    )
  }

  const single = recipes.length === 1
  const total = recipes.reduce((sum, recipe) => sum + recipe.cooks.length, 0)
  const diners = total === POT_DINERS ? 'los 2' : String(total)

  return (
    <>
      <BackLink to={back} label="Hoy" />
      <PageHeader
        title={single ? recipes[0].card.title : MEAL_LABEL[meal]}
        subtitle={`${single ? `${MEAL_LABEL[meal]} · ` : ''}${dayText(date)} · para ${diners}`}
      />
      <div className="flex flex-col gap-2">
        <StockNotices
          className="rounded-card bg-card px-3 shadow-recipiente dark:ring-1 dark:ring-border"
          notices={stockNotices(
            entry,
            day,
            day.stock,
            todayISO(),
            mealUsage(entry, day, date),
            mealUsage(entry, day, date, { onlyPending: true }),
          )}
        />
        {recipes.map((recipe) =>
          single ? (
            <RecipeCards key={recipe.optionId} recipe={recipe} />
          ) : (
            <section key={recipe.optionId} aria-label={recipe.card.title} className="flex flex-col gap-2">
              <div className="flex flex-col gap-1 pt-2">
                <h2 className="text-section">{recipe.card.title}</h2>
                <p className="flex flex-wrap gap-x-3 gap-y-1">
                  {recipe.cooks.map(({ member, person }) => (
                    <PersonDot key={member.userId} name={member.displayName} person={person} />
                  ))}
                </p>
              </div>
              <RecipeCards recipe={recipe} />
            </section>
          ),
        )}
        <p className="text-label font-normal text-muted-foreground">
          Es una orientación: manda la pauta de tu nutricionista.
        </p>
      </div>
    </>
  )
}

export function CookingCardPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? (auth.membership?.householdId ?? null) : null
  const { date = '', meal = '' } = useParams()
  const valid = isValidISODate(date) && MEAL_ORDER.some((candidate) => candidate === meal)
  const day = useDayPortions(valid ? householdId : null, date)
  const back = useTodayLink(date)

  if (!valid) return <Navigate to={ROUTES.today} replace />
  if (day.status === 'loading') {
    return (
      <>
        <BackLink to={back} label="Hoy" />
        <CookingCardSkeleton />
      </>
    )
  }
  if (day.status === 'failed') {
    return (
      <>
        <BackLink to={back} label="Hoy" />
        <p role="alert" className="text-body text-destructive">
          {LOAD_FAILED}
        </p>
        <Button type="button" variant="outline" onClick={day.reload}>
          Reintentar
        </Button>
      </>
    )
  }
  return <CookingCardContent day={day} date={date} meal={meal as MealType} />
}
