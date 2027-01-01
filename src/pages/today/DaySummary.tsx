import { ChevronDown, ChevronRight, TrendingDown, TrendingUp, TriangleAlert, Utensils } from 'lucide-react'
import { Fragment, useContext, useId, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { backFrom } from '@/components/useBackTarget'
import { PersonDot } from '@/components/PersonDot'
import { useCountUp } from '@/components/useCountUp'
import { MISSING_TEXT } from '@/components/TargetSummary'
import { Card } from '@/components/ui/card'
import { todayWarnings, warningsFragment, type DayWarning } from '@/lib/dayWarnings'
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
import { canSeeProgress } from '@/lib/household'
import { formatDecimal, formatSigned } from '@/lib/decimal'
import { addMacros, ZERO_MACROS, type Macros } from '@/lib/nutrition'
import { usePersistedState, asBoolean } from '@/lib/usePersistedState'
import { cn } from '@/lib/utils'
import { profilePath, progressPath, ROUTES } from '@/routes/paths'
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
      <div id={panelId} hidden={!open} className="flex flex-col pb-1">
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
      state={backFrom(ROUTES.today, 'Hoy')}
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
  // Lo que tardan en contar las cifras cuando cambian (por defecto, el de `useCountUp`).
  countMs?: number
}

// El «día queda por debajo» de quien tiene plan.
function KcalGapNote({ gap }: { gap: number }) {
  return (
    <p className="text-label font-normal tabular-nums text-muted-foreground">
      El día queda {formatDecimal(gap, 0)} kcal por debajo del objetivo
    </p>
  )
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

// Lo que se pinta de quien tiene objetivo, igual en las dos vistas.
function useTargetFigures({ view, entry, portions, menu, people, confirmations, date, now, countMs }: RowProps) {
  const userId = entry.member.userId
  const eaten = eatenOn({ menu, people, extraMeals: view.extraMeals }, confirmations, date, now, userId)
  const eatenKcal = eaten?.kcal ?? 0
  // Lo que se ve cuenta hasta el total nuevo; el lector de pantalla oye el final.
  const countedKcal = useCountUp(eatenKcal, { ms: countMs })
  const countedProtein = useCountUp(eaten?.protein ?? 0, { fromZero: false, ms: countMs ?? 300 })
  const { target } = portions
  // Hasta dónde llegará el día si se come lo que queda del plan (lo añadido a mano cuenta como plan, fase 36 C).
  const planned = projectedDay(view, entry, confirmations, date)
  // Día sin plan (mejora 104): la barra empieza vacía, sin cebreada del plan; el objetivo sigue de referencia.
  const noPlan = isNoPlanDay(entry, menu)
  const kcalGap = noPlan ? null : planKcalGap(planned, target)
  const estimated = estimatedEatenOn(view, confirmations, date, now, userId)
  const estimatedKcal = estimated && estimated.kcal > 0 ? estimated.kcal : null
  const minimum = unrecordedCount(confirmations, userId) > 0
  return { eaten, eatenKcal, countedKcal, countedProtein, target, planned, noPlan, kcalGap, estimatedKcal, minimum }
}

type Figures = ReturnType<typeof useTargetFigures>

// Cabecera de la fila: nombre, kcal, chevron y barra.
function RowHead({ entry, figures, open }: { entry: DayPerson; figures: Figures; open: boolean }) {
  const { member, person } = entry
  const { eatenKcal, countedKcal, target, planned, noPlan, minimum } = figures
  return (
    <>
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
    </>
  )
}

const ROW_BUTTON =
  'flex min-h-11 w-full flex-col justify-center gap-1.5 rounded-inner text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring'

// «Mi día»: kcal y los macros en una línea. Un toque abre las tres barras de macros (el estado se recuerda).
function TargetRow(props: RowProps) {
  const { entry, menu, confirmations, date } = props
  // Fase 62: la etapa que fija el objetivo de ese día, si la hay.
  const period = entry.status.status === 'ready' ? entry.status.period : null
  const [open, setOpen] = usePersistedState(`today:macros-open:${entry.member.userId}`, false, { parse: asBoolean })
  const panelId = useId()
  const figures = useTargetFigures(props)
  const { eaten, countedProtein, target, planned, noPlan, kcalGap, estimatedKcal } = figures
  return (
    <>
      <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((value) => !value)} className={ROW_BUTTON}>
        <RowHead entry={entry} figures={figures} open={open} />
        <span className={MACRO_LINE}>
          <MacroParts intake={{ ...(eaten ?? ZERO_MACROS), protein: countedProtein }} target={target} />{' '}
          {noPlan ? (
            <span className="whitespace-nowrap">día sin plan</span>
          ) : (
            <span className="whitespace-nowrap">plan {formatDecimal(planned.kcal, 0)} kcal</span>
          )}
          {estimatedKcal !== null && (
            <span className="whitespace-nowrap">~{formatDecimal(estimatedKcal, 0)} kcal estimadas</span>
          )}
        </span>
        <ProteinMealsLine entry={entry} menu={menu} confirmations={confirmations} date={date} />
        {period && <span className={cn(MACRO_LINE, 'truncate')}>Etapa: {period.name}</span>}
      </button>
      <div id={panelId} hidden={!open} className={cn(open && 'flex flex-col gap-3')}>
        {open && <MacroBars person={entry.person} eaten={eaten} planned={planned} target={target} hidePlan={noPlan} />}
        {open && kcalGap !== null && <KcalGapNote gap={kcalGap} />}
      </div>
    </>
  )
}

// «Casa»: por persona, nombre y kcal, barra y proteína; lo demás (`children` incluido) al tocarla. Se abre plegada.
function FoldedRow({ children, ...props }: RowProps & { children: ReactNode }) {
  const { entry, menu, confirmations, date } = props
  const period = entry.status.status === 'ready' ? entry.status.period : null
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const figures = useTargetFigures(props)
  const { eaten, countedProtein, target, planned, noPlan, kcalGap, estimatedKcal } = figures
  return (
    <>
      <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((value) => !value)} className={ROW_BUTTON}>
        <RowHead entry={entry} figures={figures} open={open} />
        {!open && (
          <span className="flex items-baseline justify-between gap-2 text-label font-normal tabular-nums text-muted-foreground">
            Proteína
            <span>
              <b className="text-foreground">{formatDecimal(countedProtein, 0)}</b> / {formatDecimal(target.protein, 0)} g
            </span>
          </span>
        )}
      </button>
      <div id={panelId} hidden={!open} className={cn(open && 'flex flex-col gap-1.5')}>
        {open && (
          <>
            <MacroBars person={entry.person} eaten={eaten} planned={planned} target={target} hidePlan={noPlan} />
            <p className={cn(MACRO_LINE, 'pt-1.5')}>
              <span>{noPlan ? 'Día sin plan' : `Plan del día: ${formatDecimal(planned.kcal, 0)} kcal`}</span>
              {estimatedKcal !== null && <span>~{formatDecimal(estimatedKcal, 0)} kcal estimadas</span>}
            </p>
            {kcalGap !== null && <KcalGapNote gap={kcalGap} />}
            <ProteinMealsLine entry={entry} menu={menu} confirmations={confirmations} date={date} />
            {period && <p className={cn(MACRO_LINE, 'truncate')}>Etapa: {period.name}</p>}
            {children}
          </>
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
  menu: DayView['menu']
  confirmations: MealConfirmation[]
  date: string
  now: Date
  isToday: boolean
  // Quien mira: a esa persona se le habla de tú.
  userId?: string | null
  // Vista «Casa»: cada persona, plegada.
  folded?: boolean
  countMs?: number
}

export function DaySummary({ view, people, menu, confirmations, date, now, isToday, userId = null, folded = false, countMs }: Props) {
  // Hoy los avisos van a la lista de avisos y a «Pendientes»; en un día futuro, dentro de la tarjeta (con la misma
  // previsión que las tarjetas de comida). Lo pasado ya no se puede arreglar: no avisa.
  const warnings = date > todayISO(now) ? todayWarnings({ ...view, people, menu }, confirmations, date, now) : []

  return (
    <Card>
      <ul className="flex flex-col divide-y divide-border">
        {people.map((entry) => {
          const { member, person, status, portions } = entry
          const rest = (
            <>
              <UnrecordedNote confirmations={confirmations} userId={member.userId} />
              {isToday && <FitNowButton view={view} entry={entry} confirmations={confirmations} date={date} />}
              {isToday && entry.trend && canSeeProgress(member, userId) && <TrendLink trend={entry.trend} userId={member.userId} />}
            </>
          )
          const row = portions && { view, entry, portions, menu, people, confirmations, date, now, countMs }
          return (
            <li key={member.userId} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
              {row && folded ? (
                <FoldedRow {...row}>{rest}</FoldedRow>
              ) : (
                <>
                  {row ? (
                    <TargetRow {...row} />
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <PersonDot name={member.displayName} person={person} />
                        {status.status !== 'ready' && (
                          <Link to={profilePath(member.userId)} state={backFrom(ROUTES.today, 'Hoy')} className="inline-flex min-h-11 items-center text-body underline">
                            {MISSING_TEXT[status.status]}
                          </Link>
                        )}
                      </div>
                      <IntakeLine view={view} confirmations={confirmations} date={date} now={now} userId={member.userId} />
                    </>
                  )}
                  {rest}
                </>
              )}
            </li>
          )
        })}
      </ul>
      <WarningsToggle warnings={warnings} userId={userId} />
    </Card>
  )
}
