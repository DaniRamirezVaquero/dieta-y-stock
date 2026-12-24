import { Calculator, ChevronDown, ChevronRight, ChevronUp, ClipboardCheck, Plus, SlidersHorizontal, TriangleAlert } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { PersonDot } from '@/components/PersonDot'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ACTIVITY_MIN_DAYS, ACTIVITY_STALE_NOTICE_DAYS, ACTIVITY_WINDOW_DAYS } from '@/lib/activity'
import { daysBetween, formatDayRecent, todayISO } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import { cn } from '@/lib/utils'
import { ROUTES } from '@/routes/paths'
import { targetSteps, type Step, type StepOrigin } from '@/components/targetSteps'
import { WARNING_BOX } from '@/components/targetText'
import { lowCarbs, lowFat, paceOf, type Recommendation } from '@/lib/recommendedTarget'
import { ACTIVITY_FACTOR, MEASURED_REST_FACTOR, type ActivityLevel, type DailyTarget, type TargetMode, type TargetStatus } from '@/lib/targets'

export const ACTIVITY_LEVEL_LABEL: Record<ActivityLevel, string> = {
  sedentary: 'Sedentario',
  semisedentary: 'Semisedentario',
  light: 'Ligero',
  moderate: 'Moderado',
  high: 'Alto',
}

export const MISSING_TEXT = {
  missingProfile: 'Falta el perfil',
  missingMeasurement: 'Añade una medida',
} as const

function Macros({ target }: { target: DailyTarget }) {
  return (
    <p className="text-label tabular-nums text-muted-foreground">
      <abbr title="proteína">P</abbr> {target.proteinG} g · <abbr title="grasa">G</abbr> {target.fatG} g ·{' '}
      <abbr title="hidratos">H</abbr> {target.carbsG} g
    </p>
  )
}

type TargetPanelProps = {
  name: string
  person: 1 | 2
  status: TargetStatus
  href: string
}

// Panel por persona de «Más»: enlace a su perfil con el objetivo del día.
export function TargetPanel({ name, person, status, href }: TargetPanelProps) {
  return (
    <Link
      to={href}
      className="flex min-h-11 flex-col gap-1.5 rounded-inner bg-secondary p-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
    >
      <span className="flex items-center justify-between gap-1">
        <PersonDot name={name} person={person} />
        <ChevronRight className="size-5 text-muted-foreground" strokeWidth={1.9} aria-hidden />
      </span>
      {status.status === 'ready' ? (
        <>
          <p className="text-quantity">
            {formatDecimal(status.target.kcal, 0)} <small className="text-label font-normal text-muted-foreground">kcal</small>
          </p>
          <Macros target={status.target} />
        </>
      ) : (
        <p className="text-body text-muted-foreground">{MISSING_TEXT[status.status]}</p>
      )}
    </Link>
  )
}

type TargetBreakdownProps = {
  target: DailyTarget
  measuredOn: string
  // Fecha de la medida de la que sale el % de grasa, si no es la del peso.
  bodyFatOn?: string | null
  activityLevel: ActivityLevel
  goalAdjustmentPct: number
  // Fase 62: nombre de la etapa activa, si la hay (el ajuste ya es el suyo).
  periodName?: string
  // #111: g/kg que se han usado y qué macros fija la etapa (lo demás lo heredan del perfil o del Recomendado).
  proteinGPerKg: number
  fatGPerKg: number
  periodSetsProtein?: boolean
  periodSetsFat?: boolean
  // Fase 43 E: kcal que suma (o resta) una propuesta de ajuste aceptada; 0 o ausente = sin corrección.
  kcalCorrection?: number
  // #72: modo del perfil (ausente = Manual) y, en Recomendado, el cálculo con sus topes y suelos.
  mode?: TargetMode
  recommendation?: Recommendation
  // Lo que calcularía el Recomendado si no mandara la etapa.
  comparisonKcal?: number
  // Ruta para apuntar una medida cuando falta un % de grasa fiable.
  measurePath?: string
  // Oferta de pasar a Recomendado.
  offer?: ReactNode
}

const NBSP = ' '

export const ACTIVITY_UNAVAILABLE_TEXT = 'No se ha podido cargar tu actividad: se usa el nivel'
export const insufficientText = (days: number, level: string): string =>
  `Solo ${days} de los últimos ${ACTIVITY_WINDOW_DAYS} días tienen actividad válida (hacen falta ${ACTIVITY_MIN_DAYS}): se usa tu nivel «${level}».`
export const staleActivityText = (days: number): string =>
  `Actividad de hace ${days} días: abre Mi Fitness para sincronizar.`

// La fórmula del objetivo, en fichas: «1.781 basal × 1,55 actividad − 15 % objetivo = 2.346 kcal».
export type FormulaToken = { kind: 'chip'; value: string; label: string; result?: true } | { kind: 'op'; text: string }

const chip = (value: string, label: string): Extract<FormulaToken, { kind: 'chip' }> => ({ kind: 'chip', value, label })
const op = (text: string): FormulaToken => ({ kind: 'op', text })

export function formulaTokens({ target, activityLevel, goalAdjustmentPct, kcalCorrection = 0, mode, periodName, recommendation }: TargetBreakdownProps): FormulaToken[] {
  const tokens: FormulaToken[] = [chip(formatDecimal(target.bmrKcal, 0), 'basal')]
  if (target.activity.source === 'measured') {
    tokens.push(
      op('×'),
      chip(formatDecimal(MEASURED_REST_FACTOR, 3), 'digestión'),
      op('+'),
      chip(formatDecimal(target.activity.activeKcal, 0), 'actividad'),
    )
  } else {
    tokens.push(op('×'), chip(formatDecimal(ACTIVITY_FACTOR[activityLevel], 3), 'actividad'))
  }
  if (mode === 'recommended' && !periodName && recommendation) {
    // En Recomendado la ficha dice las kcal que se quitan (o suman) y por qué.
    const delta = Math.round(target.kcal - kcalCorrection - target.tdeeKcal)
    const { limits } = recommendation
    const capped = limits.some((limit) => limit === 'cap25' || limit === 'capKcal' || limit === 'surplusCap')
    const label = limits.includes('bmr') || limits.includes('carbs') ? 'suelo' : capped ? 'tope' : 'ritmo'
    if (delta !== 0) tokens.push(op(delta < 0 ? '−' : '+'), chip(formatDecimal(Math.abs(delta), 0), label))
  } else if (goalAdjustmentPct !== 0) {
    tokens.push(op(goalAdjustmentPct < 0 ? '−' : '+'), chip(`${formatDecimal(Math.abs(goalAdjustmentPct))}${NBSP}%`, periodName ? 'etapa' : 'manual'))
  }
  if (kcalCorrection !== 0) tokens.push(op(kcalCorrection < 0 ? '−' : '+'), chip(formatDecimal(Math.abs(kcalCorrection), 0), 'corrección'))
  tokens.push(op('='), { ...chip(formatDecimal(target.kcal, 0), 'kcal'), result: true })
  return tokens
}

// «−20 % sobre tu gasto · ritmo estimado 0,55 %/semana», o la pauta de la etapa.
export function adjustmentText({ target, goalAdjustmentPct, mode, periodName }: TargetBreakdownProps): string {
  const digits = mode === 'recommended' && !periodName ? 0 : 1
  const rounded = Number(goalAdjustmentPct.toFixed(digits))
  const pct = rounded === 0 ? 'Sin ajuste' : `${rounded < 0 ? '−' : '+'}${formatDecimal(Math.abs(rounded), digits)}${NBSP}%`
  if (periodName) return `Manda la pauta de tu nutricionista: ${pct.toLowerCase()} sobre tu gasto`
  const pace = target.weightKg ? Math.abs(paceOf(target.tdeeKcal, target.kcal, target.weightKg)) : 0
  const paceText = pace >= 0.005 ? ` · ritmo estimado ${formatDecimal(pace, 2)}${NBSP}%/semana` : ''
  return `${pct} sobre tu gasto${paceText}`
}

// De dónde sale la basal y, si la actividad se midió, de cuántos días.
export function basalSource({ target, measuredOn, bodyFatOn }: TargetBreakdownProps): string {
  const day = formatDayRecent(measuredOn, todayISO())
  const fatDay = bodyFatOn && bodyFatOn !== measuredOn ? ` y % de grasa del ${formatDayRecent(bodyFatOn, todayISO())}` : ''
  const basal =
    target.method === 'katch_mcardle' && target.leanMassKg !== null
      ? `Basal por tu masa magra de ${formatDecimal(target.leanMassKg)} kg (medida del ${day}${fatDay}).`
      : `Sin % de grasa: basal estimada con peso, altura y edad (medida del ${day}).`
  if (target.activity.source !== 'measured') return basal
  const { days, discarded } = target.activity
  const dropped = discarded > 0 ? `, ${discarded} ${discarded === 1 ? 'descartado' : 'descartados'} por atípicos` : ''
  return `${basal} Actividad: mediana de ${days} ${days === 1 ? 'día' : 'días'} (kcal totales − basal${dropped}).`
}

function FormulaChip({ token, stage }: { token: Extract<FormulaToken, { kind: 'chip' }>; stage?: boolean }) {
  return (
    <span
      className={cn(
        'flex min-w-0 flex-col items-center rounded-[10px] px-1 py-1.5 tabular-nums',
        token.result ? (stage ? 'bg-foreground text-background' : 'bg-primary text-primary-foreground') : 'bg-card',
      )}
    >
      <span className="text-[15px] leading-tight font-[750]">{token.value}</span>
      <span className={cn('text-[10.5px] leading-tight font-normal', token.result ? (stage ? 'text-background' : 'text-primary-foreground') : 'text-muted-foreground')}>
        {token.label}
      </span>
    </span>
  )
}

function Formula({ tokens, stage }: { tokens: FormulaToken[]; stage: boolean }) {
  // Una sola línea: las cifras y la etiqueta de cada chip son cortas a propósito.
  const last = tokens.length - 2
  return (
    <div className="flex items-center justify-between gap-0.5">
      {tokens.slice(0, last).map((token, index) =>
        token.kind === 'op' ? (
          <span key={index} aria-hidden className="text-label font-normal text-muted-foreground">
            {token.text}
          </span>
        ) : (
          <FormulaChip key={index} token={token} />
        ),
      )}
      <span className="flex items-center gap-0.5">
        <span className="text-label font-normal text-muted-foreground">=</span>
        <FormulaChip token={tokens[tokens.length - 1] as Extract<FormulaToken, { kind: 'chip' }>} stage={stage} />
      </span>
    </div>
  )
}

const ORIGIN = {
  stage: { Icon: ClipboardCheck, label: 'Pauta', tone: 'bg-foreground text-background' },
  manual: { Icon: SlidersHorizontal, label: 'Manual', tone: 'bg-foreground text-background' },
  app: { Icon: Calculator, label: 'Táper', tone: 'bg-card' },
} satisfies Record<StepOrigin, unknown>

const PILL = 'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-label'

function StepItem({ step }: { step: Step }) {
  const origin = step.origin ? ORIGIN[step.origin] : null
  return (
    <li className="flex flex-col gap-1 border-t border-border py-2.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h3 className="text-body font-[650]">{step.name}</h3>
        {origin && (
          <span className={cn(PILL, origin.tone)}>
            <origin.Icon className="size-3.5 shrink-0" strokeWidth={1.9} aria-hidden />
            {origin.label}
          </span>
        )}
        {step.tag && <span className={cn(PILL, 'bg-card')}>{step.tag}</span>}
        <span className="ml-auto text-[17px] font-bold whitespace-nowrap tabular-nums">
          {step.value} <small className="text-label text-muted-foreground">{step.unit}</small>
        </span>
      </div>
      <p className="text-label font-normal text-muted-foreground tabular-nums">{step.text}</p>
      {step.rows && (
        <dl className="mt-1 flex flex-col gap-1 rounded-inner bg-card px-2.5 py-2 text-label tabular-nums">
          {step.rows.map(([term, detail]) => (
            <div key={term} className="flex justify-between gap-3">
              <dt className="min-w-0 font-normal text-muted-foreground">{term}</dt>
              <dd className="min-w-0 text-right">{detail}</dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  )
}

function MacroColumn({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex flex-col px-3 first:pl-0 last:pr-0 tabular-nums">
      <span className="text-[26px] leading-tight font-[750]">
        {value}
        <small className="text-label font-normal text-muted-foreground"> g</small>
      </span>
      <span className="text-label font-normal text-muted-foreground">{label}</span>
    </div>
  )
}

export function TargetBreakdown(props: TargetBreakdownProps) {
  const { target } = props
  const { mode = 'manual', periodName, recommendation, comparisonKcal, measurePath, offer } = props
  const recommended = mode === 'recommended' && !periodName
  const Icon = periodName ? ClipboardCheck : recommended ? Calculator : SlidersHorizontal
  const badge = periodName ? `Pauta · etapa «${periodName}»` : recommended ? 'Recomendado' : 'Manual'
  const belowBasal = mode === 'manual' && !periodName && target.kcal < target.bmrKcal
  // Plegado cuando lo urgente es otra cosa (bajo el basal u oferta); lo que la persona toque manda.
  const [toggled, setToggled] = useState<boolean | null>(null)
  const open = toggled ?? !(belowBasal || offer)
  const stepsId = useId()

  return (
    <Card>
      <div className="flex flex-col gap-1.5">
        <p className="text-[48px] leading-none font-[800] tracking-tight tabular-nums">
          {formatDecimal(target.kcal, 0)} <small className="text-[18px] font-normal tracking-normal text-muted-foreground">kcal al día</small>
        </p>
        <div className="flex flex-wrap gap-1.5">
          <span className={cn(PILL, 'max-w-full', periodName ? 'bg-foreground text-background' : 'bg-secondary')}>
            <Icon className="size-3.5 shrink-0" strokeWidth={1.9} aria-hidden />
            <span className="min-w-0 break-words">{badge}</span>
          </span>
          {recommended && recommendation?.lowConfidence && (
            <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-label text-warning-foreground">
              <TriangleAlert className="size-3.5 shrink-0" strokeWidth={1.9} aria-hidden />
              Menos preciso
            </span>
          )}
        </div>
        <p className="text-body tabular-nums text-muted-foreground">{adjustmentText(props)}</p>
      </div>
      <div className="grid grid-cols-3 divide-x divide-border">
        <MacroColumn value={target.proteinG} label="proteína" />
        <MacroColumn value={target.fatG} label="grasa" />
        <MacroColumn value={target.carbsG} label="hidratos" />
      </div>
      {offer}
      {belowBasal && (
        <div role="status" className={WARNING_BOX}>
          <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
          <p>
            <strong>Por debajo de tu basal.</strong> Son {formatDecimal(target.bmrKcal - target.kcal, 0)} kcal menos de las{' '}
            {formatDecimal(target.bmrKcal, 0)} que gasta tu cuerpo en reposo. Coméntalo con tu nutricionista o recorta menos.
          </p>
        </div>
      )}
      {!target.carbsClamped && lowCarbs(target.carbsG, target.weightKg) && (
        <div role="status" className={WARNING_BOX}>
          <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
          <p>
            <strong>Pocos hidratos</strong>: {target.carbsG} g al día, por debajo de lo habitual si entrenas. Coméntalo con tu nutricionista.
          </p>
        </div>
      )}
      {mode === 'manual' && !periodName && lowFat(target.fatG, target.kcal) && (
        <p role="status" className="text-label font-normal text-muted-foreground">
          La grasa baja del 20 % de las kcal: no conviene mantenerlo mucho tiempo.
        </p>
      )}
      {recommended && recommendation?.lowConfidence && (
        <div className="flex flex-col gap-2 rounded-inner bg-secondary px-3 py-2.5">
          <p className="text-body">
            <strong>Falta un % de grasa fiable.</strong>{' '}
            {recommendation.targetPacePct > 0 && recommendation.baseKcal < target.tdeeKcal
              ? 'Mientras, vamos a un ritmo prudente del 0,5 % por semana.'
              : 'Mientras, el cálculo es menos preciso.'}
          </p>
          {measurePath && (
            <Button asChild variant="outline" className="min-h-11 self-start">
              <Link to={measurePath}>
                <Plus aria-hidden />
                Añadir una medida
              </Link>
            </Button>
          )}
        </div>
      )}
      <div className="flex flex-col rounded-inner bg-secondary px-2.5 pb-3">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={stepsId}
          onClick={() => setToggled(!open)}
          className="flex min-h-11 items-center justify-between gap-2 rounded-inner text-left focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring"
        >
          <span className="text-body font-[650]">Cómo sale</span>
          <span className="flex items-center gap-1 text-label text-muted-foreground">
            {open ? 'Menos' : 'Ver cada número'}
            {open ? <ChevronUp className="size-5" strokeWidth={1.9} aria-hidden /> : <ChevronDown className="size-5" strokeWidth={1.9} aria-hidden />}
          </span>
        </button>
        <Formula tokens={formulaTokens(props)} stage={Boolean(periodName)} />
        <div id={stepsId}>
          {open && (
            <>
              <ol className="mt-2.5">
                {targetSteps(props).map((step) => (
                  <StepItem key={step.name} step={step} />
                ))}
              </ol>
              <p className="border-t border-border pt-2.5 text-label font-normal text-muted-foreground">{basalSource(props)}</p>
            </>
          )}
        </div>
      </div>
      {recommended && recommendation?.limits.includes('underweight') && (
        <p role="status" className="text-body">Con un IMC por debajo de 18,5 no recortamos: consulta a un profesional.</p>
      )}
      {recommended && recommendation?.suggestPause && (
        <p role="status" className="text-body">El recorte que cabe queda por debajo de 150 kcal: mejor mantener o hacer una pausa.</p>
      )}
      {periodName && comparisonKcal !== undefined && (
        <div className="flex flex-col gap-1 rounded-inner border border-dashed border-field-border px-3 py-2.5">
          <p className="flex items-center justify-between gap-2 text-body">
            <span className="flex min-w-0 items-center gap-1.5">
              <Calculator className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
              Sin la etapa, Táper calcularía
            </span>
            <span className="shrink-0 font-[750] tabular-nums text-muted-foreground">{formatDecimal(comparisonKcal, 0)} kcal</span>
          </p>
          <p className="text-label font-normal text-muted-foreground">
            Solo para comparar: no cambia tu objetivo. Tu perfil vuelve a mandar cuando acabe la etapa.
          </p>
        </div>
      )}
      {target.activity.source === 'insufficient' && (
        <p role="status" className="text-label tabular-nums text-muted-foreground">
          {insufficientText(target.activity.days, ACTIVITY_LEVEL_LABEL[props.activityLevel])}{' '}
          <Link to={ROUTES.health} className="text-primary underline">
            Ver Salud
          </Link>
        </p>
      )}
      {target.activity.source === 'measured' &&
        target.activity.lastDay !== null &&
        daysBetween(target.activity.lastDay, todayISO()) > ACTIVITY_STALE_NOTICE_DAYS && (
          <p role="status" className="text-label tabular-nums text-muted-foreground">
            {staleActivityText(daysBetween(target.activity.lastDay, todayISO()))}{' '}
            <Link to={ROUTES.health} className="text-primary underline">
              Ver Salud
            </Link>
          </p>
        )}
      {target.activity.source === 'unavailable' && (
        <p role="status" className="text-label text-muted-foreground">
          {ACTIVITY_UNAVAILABLE_TEXT} «{ACTIVITY_LEVEL_LABEL[props.activityLevel]}».
        </p>
      )}
      {target.carbsClamped && (
        <div role="status" className="flex gap-2 rounded-card bg-warning-soft p-3 text-body text-warning-foreground">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
          <p>
            <strong>Los hidratos se quedan en 0 g</strong>: la proteína y la grasa ya cubren las kcal. Baja los g/kg.
          </p>
        </div>
      )}
      {recommended && (
        <p className="text-label font-normal text-muted-foreground">
          {recommendation && recommendation.targetPacePct > 0 && recommendation.baseKcal < target.tdeeKcal &&
            'Para perder grasa, ve en bloques de 8–12 semanas, con una pausa en mantenimiento si la necesitas. '}
          En embarazo, lactancia, trastornos alimentarios u otra condición médica, usa Manual con un profesional.
        </p>
      )}
      <p className="text-label font-normal text-muted-foreground">
        Es una orientación: manda la pauta de tu nutricionista.
      </p>
    </Card>
  )
}
