import { ChevronDown, ChevronRight, TrendingDown, TrendingUp, TriangleAlert, Utensils } from 'lucide-react'
import { Fragment, useContext, useId, useState } from 'react'
import { Link } from 'react-router'
import { PersonDot } from '@/components/PersonDot'
import { useCountUp } from '@/components/useCountUp'
import { MISSING_TEXT } from '@/components/TargetSummary'
import { Card } from '@/components/ui/card'
import { dayWarnings, todayWarnings, warningsFragment, type DayWarning } from '@/lib/dayWarnings'
import { isNoPlanDay, type DayView } from '@/lib/dayView'
import { extraIntakeOn } from '@/lib/extraMeals'
import { shortfallOf } from '@/lib/fitNow'
import { eatenOn } from '@/lib/freeMealIntake'
import { projectedDay } from '@/lib/dayProjection'
import { estimatedEatenOn, unrecordedCount } from '@/lib/honestTotals'
import { dayIntake, plannedMealMacros } from '@/lib/mealIntake'
import { PROTEIN_MEALS, proteinMealDots } from '@/lib/proteinMeals'
import { planKcalGap } from '@/lib/planCoverage'
import type { MealConfirmation } from '@/lib/mealLogs'
import { todayISO } from '@/lib/dates'
import { formatDecimal, formatSigned } from '@/lib/decimal'
import { addMacros, ZERO_MACROS, type Macros } from '@/lib/nutrition'
import { usePersistedState, asBoolean } from '@/lib/usePersistedState'
import { cn } from '@/lib/utils'
import { profilePath, progressPath } from '@/routes/paths'
import { DayWarnings } from './DayWarnings'
import { EatenBar } from './EatenBar'
import { FitNowContext } from './fitNowContext'
import { MacroBars } from './MacroBars'
import type { DayPerson } from './useDayPortions'

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

const MACRO_LETTERS = [
  ['P', 'proteína', 'protein'],
  ['H', 'hidratos', 'carbs'],
  ['G', 'grasa', 'fat'],
] as const

// «P 67/166 g»: la letra en negrita para encontrarla de un vistazo; con `target`, cada macro frente a su objetivo.
function MacroParts({ intake, target }: { intake: Macros; target?: Macros }) {
  return MACRO_LETTERS.map(([letter, title, macro]) => (
    <Fragment key={letter}>
      {' '}
      <span className="whitespace-nowrap">
        <abbr title={title} className="font-bold text-foreground no-underline">{letter}</abbr> {formatDecimal(intake[macro], 0)}
        {target && `/${formatDecimal(target[macro], 0)} g`}
      </span>
    </Fragment>
  ))
}

const MACRO_LINE = 'flex flex-wrap gap-x-3 text-label font-normal tabular-nums text-muted-foreground'

// Quien no tiene objetivo no tiene barra: solo lo que haya apuntado.
function IntakeLine({ view, confirmations, date, now, userId }: { view: DayView; confirmations: MealConfirmation[]; date: string; now: Date; userId: string }) {
  const parts = [dayIntake(confirmations, userId), extraIntakeOn(view.extraMeals, date, userId)].filter((part): part is Macros => part !== null)
  if (parts.length === 0) return null
  const intake = parts.reduce(addMacros, ZERO_MACROS)
  const estimated = estimatedEatenOn(view, confirmations, date, now, userId)
  const minimum = unrecordedCount(confirmations, userId) > 0
  return (
    <p className={MACRO_LINE}>
      Comido {minimum ? '≥ ' : ''}{formatDecimal(intake.kcal, 0)} kcal
      <MacroParts intake={intake} />
      {estimated && estimated.kcal > 0 && (
        <span className="whitespace-nowrap">~{formatDecimal(estimated.kcal, 0)} kcal estimadas</span>
      )}
    </p>
  )
}

// Las comidas del día que esta persona cerró sin registrar: no suman en «Comido».
function UnrecordedNote({ confirmations, userId }: { confirmations: MealConfirmation[]; userId: string }) {
  const count = unrecordedCount(confirmations, userId)
  if (count === 0) return null
  return (
    <p className="text-label font-normal text-muted-foreground">
      {count === 1 ? '1 comida sin registrar no cuenta' : `${count} comidas sin registrar no cuentan`}
    </p>
  )
}

// Avisos de la dieta de otro día: una línea compacta dentro de la tarjeta que se despliega.
function WarningsToggle({ warnings, userId }: { warnings: DayWarning[]; userId: string | null }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const fragment = warningsFragment(warnings, userId)
  if (!fragment) return null
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-1">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center gap-2 rounded-inner text-left text-body text-warning-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
      >
        <TriangleAlert className="size-5 shrink-0" strokeWidth={1.9} aria-hidden />
        <span className="min-w-0 flex-1">{capitalize(fragment)}</span>
        <ChevronDown className={cn('size-5 shrink-0 transition-transform', open && 'rotate-180')} strokeWidth={1.9} aria-hidden />
      </button>
      <div id={panelId} hidden={!open} className="flex flex-col gap-2 pb-1">
        {open && <DayWarnings warnings={warnings} userId={userId} isToday={false} />}
      </div>
    </div>
  )
}

// Fase 43: una línea discreta con la tendencia del peso que lleva a «Progreso». Solo con un ritmo fiable.
function TrendLink({ trend, userId }: { trend: NonNullable<DayPerson['trend']>; userId: string }) {
  const Icon = trend.kgPerWeek > 0 ? TrendingUp : TrendingDown
  return (
    <Link
      to={progressPath(userId)}
      className="flex min-h-11 items-center gap-2 rounded-inner text-label font-normal text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
    >
      <Icon className="size-4 shrink-0" strokeWidth={1.9} aria-hidden />
      <span className="min-w-0 flex-1 tabular-nums">
        <b className="text-foreground">{formatDecimal(trend.trendKg, 1)} kg</b> · {formatSigned(trend.kgPerWeek, 1)} kg/sem
      </span>
      <span className="inline-flex items-center gap-0.5">
        Ver progreso
        <ChevronRight className="size-4" strokeWidth={1.9} aria-hidden />
      </span>
    </Link>
  )
}

type RowProps = {
  view: DayView
  entry: DayPerson
  portions: NonNullable<DayPerson['portions']>
  menu: DayView['menu']
  people: DayPerson[]
  confirmations: MealConfirmation[]
  date: string
  now: Date
}

// Mejora 100: «Proteína por comida» con 4 puntos (desayuno, almuerzo, merienda, cena) bajo los macros.
// Confirmada cuenta con lo registrado; sin confirmar, con lo previsto. Sin peso no sale la línea.
function ProteinMealsLine({ entry, menu, confirmations, date }: { entry: DayPerson; menu: DayView['menu']; confirmations: MealConfirmation[]; date: string }) {
  // En un día sin plan los puntos solo salen de lo registrado (mejora 104).
  const noPlan = isNoPlanDay(entry, menu)
  const weightKg = entry.status.status === 'ready' ? entry.status.target.weightKg : undefined
  const proteinByMeal = Object.fromEntries(
    PROTEIN_MEALS.map((meal) => {
      const log = confirmations
        .find((item) => item.date === date && item.meal === meal)
        ?.logs.find((item) => item.userId === entry.member.userId)
      const protein = log ? (log.macros?.protein ?? null) : noPlan ? null : (plannedMealMacros(entry, meal, entry.menu)?.protein ?? null)
      return [meal, protein]
    }),
  )
  const dots = proteinMealDots(proteinByMeal, weightKg)
  if (!dots) return null
  const full = dots.filter((dot) => dot === 1).length
  const half = dots.filter((dot) => dot === 0.5).length
  const count = full + half / 2
  const countLabel = Number.isInteger(count) ? String(count) : count.toFixed(1).replace('.', ',')
  return (
    <span className={MACRO_LINE}>
      <span className="sr-only">
        {full} de 4 comidas con proteína suficiente{half > 0 ? ` y ${half} a medias` : ''}
      </span>
      <span aria-hidden className="flex items-center gap-2">
        Proteína por comida
        <span className="flex items-center gap-1.5">
          {dots.map((dot, index) => (
            <span
              key={index}
              data-protein-dot={dot === 1 ? 'filled' : dot === 0.5 ? 'half' : 'empty'}
              className={cn(
                'relative size-2.5 overflow-hidden rounded-full border',
                dot === 1 ? 'border-transparent bg-person-1' : 'border-muted-foreground/50 bg-transparent',
                dot === 1 && entry.person === 2 && 'bg-person-2',
              )}
            >
              {dot === 0.5 && (
                <span className={cn('absolute inset-y-0 left-0 w-1/2 bg-person-1', entry.person === 2 && 'bg-person-2')} />
              )}
            </span>
          ))}
        </span>
        <span className="tabular-nums">{countLabel}/4</span>
      </span>
    </span>
  )
}

// Plegada: kcal y la proteína frente a su objetivo. Un toque abre las tres barras de macros (el estado se recuerda).
function TargetRow({ view, entry, portions, menu, people, confirmations, date, now }: RowProps) {
  const { member, person } = entry
  // Fase 62: la etapa que fija el objetivo de ese día, si la hay.
  const period = entry.status.status === 'ready' ? entry.status.period : null
  const [open, setOpen] = usePersistedState(`today:macros-open:${member.userId}`, false, { parse: asBoolean })
  const panelId = useId()
  const eaten = eatenOn({ menu, people, extraMeals: view.extraMeals }, confirmations, date, now, member.userId)
  const eatenKcal = eaten?.kcal ?? 0
  // Lo que se ve cuenta hasta el total nuevo; el lector de pantalla oye el final.
  const countedKcal = useCountUp(eatenKcal)
  const { target } = portions
  // Hasta dónde llegará el día si se come lo que queda del plan (lo añadido a mano cuenta como plan, fase 36 C).
  const planned = projectedDay(view, entry, confirmations, date)
  // Día sin plan (mejora 104): la barra empieza vacía, sin cebreada del plan; el objetivo sigue de referencia.
  const noPlan = isNoPlanDay(entry, menu)
  const kcalGap = noPlan ? null : planKcalGap(planned, target)
  const estimated = estimatedEatenOn(view, confirmations, date, now, member.userId)
  const minimum = unrecordedCount(confirmations, member.userId) > 0
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full flex-col justify-center gap-1.5 rounded-inner text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
      >
        <span className="flex items-center justify-between gap-2">
          <PersonDot name={member.displayName} person={person} />
          <span className="flex items-center gap-1 tabular-nums">
            {/* A la vista, solo las cifras (lo comido manda); el lector de pantalla oye la frase entera. */}
            <span className="sr-only">
              comido {minimum ? 'al menos ' : ''}{formatDecimal(eatenKcal, 0)} / {formatDecimal(target.kcal, 0)} kcal
            </span>
            <span aria-hidden data-kcal className="text-section whitespace-nowrap">
              {minimum ? '≥ ' : ''}{formatDecimal(countedKcal, 0)}{' '}
              <span className="text-label text-muted-foreground">/ {formatDecimal(target.kcal, 0)} kcal</span>
            </span>
            <ChevronDown
              className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')}
              strokeWidth={1.9}
              aria-hidden
            />
          </span>
        </span>
        <EatenBar person={person} eaten={eatenKcal} planned={noPlan ? 0 : planned.kcal} target={target.kcal} />
        <span className={MACRO_LINE}>
          <MacroParts intake={eaten ?? ZERO_MACROS} target={target} />{' '}
          {noPlan ? (
            <span className="whitespace-nowrap">día sin plan</span>
          ) : (
            <span className="whitespace-nowrap">plan {formatDecimal(planned.kcal, 0)} kcal</span>
          )}
          {estimated && estimated.kcal > 0 && (
            <span className="whitespace-nowrap">~{formatDecimal(estimated.kcal, 0)} kcal estimadas</span>
          )}
        </span>
        <ProteinMealsLine entry={entry} menu={menu} confirmations={confirmations} date={date} />
        {period && <span className={cn(MACRO_LINE, 'truncate')}>Etapa: {period.name}</span>}
      </button>
      <div id={panelId} hidden={!open} className={cn(open && 'flex flex-col gap-3')}>
        {open && (
          <MacroBars person={person} eaten={eaten} planned={planned} target={target} hidePlan={noPlan} />
        )}
        {open && kcalGap !== null && (
          <p className="text-label font-normal tabular-nums text-muted-foreground">
            El día queda {formatDecimal(kcalGap, 0)} kcal por debajo del objetivo
          </p>
        )}
      </div>
    </>
  )
}

// «Qué encaja ahora» (issue 117): discreto, solo hoy y a quien le falta.
function FitNowButton({ view, entry, confirmations, date }: { view: DayView; entry: DayPerson; confirmations: MealConfirmation[]; date: string }) {
  const fit = useContext(FitNowContext)
  if (!fit || date !== fit.today || !shortfallOf(view, entry, confirmations, date)) return null
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() => fit.open(entry.member.userId)}
      className="flex min-h-11 w-full items-center gap-2 rounded-inner text-left text-body font-[650] text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
    >
      <Utensils className="size-4 shrink-0" strokeWidth={1.9} aria-hidden />
      <span className="min-w-0 flex-1">Qué encaja ahora</span>
      <ChevronRight className="size-4 shrink-0" strokeWidth={1.9} aria-hidden />
    </button>
  )
}

type Props = {
  // El día, para sugerir qué añadir con lo que hay en casa (fase 36 C).
  view: DayView
  // Quienes tienen barra: en «Mi día», solo quien mira.
  people: DayPerson[]
  // De quiénes salen los avisos de la dieta (son de la casa); sin él, los de `people`.
  warningPeople?: DayPerson[]
  menu: DayView['menu']
  confirmations: MealConfirmation[]
  date: string
  now: Date
  isToday: boolean
  // Quien mira: a esa persona se le habla de tú.
  userId?: string | null
}

export function DaySummary({ view, people, warningPeople = people, menu, confirmations, date, now, isToday, userId = null }: Props) {
  // Hoy los avisos van a la fila flotante y a «Pendientes»; en otros días, dentro de la tarjeta.
  // Un día futuro mide la proteína como las tarjetas de comida, para no dar dos cifras distintas.
  const isFuture = date > todayISO(now)
  const warnings = isToday
    ? []
    : isFuture
      ? todayWarnings({ ...view, people: warningPeople, menu }, confirmations, date, now)
      : dayWarnings(warningPeople, undefined, menu)

  return (
    <Card>
      <ul className="flex flex-col divide-y divide-border">
        {people.map((entry) => {
          const { member, person, status, portions } = entry
          return (
            <li key={member.userId} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
              {portions ? (
                <TargetRow
                  view={view}
                  entry={entry}
                  portions={portions}
                  menu={menu}
                  people={people}
                  confirmations={confirmations}
                  date={date}
                  now={now}
                />
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <PersonDot name={member.displayName} person={person} />
                    {status.status !== 'ready' && (
                      <Link to={profilePath(member.userId)} className="inline-flex min-h-11 items-center text-body underline">
                        {MISSING_TEXT[status.status]}
                      </Link>
                    )}
                  </div>
                  <IntakeLine view={view} confirmations={confirmations} date={date} now={now} userId={member.userId} />
                </>
              )}
              <UnrecordedNote confirmations={confirmations} userId={member.userId} />
              {isToday && <FitNowButton view={view} entry={entry} confirmations={confirmations} date={date} />}
              {isToday && entry.trend && <TrendLink trend={entry.trend} userId={member.userId} />}
            </li>
          )
        })}
      </ul>
      <WarningsToggle warnings={warnings} userId={userId} />
    </Card>
  )
}
