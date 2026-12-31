import { Calculator, ChevronDown, ChevronUp, ClipboardCheck, Plus, SlidersHorizontal, TriangleAlert } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { backFrom } from '@/components/useBackTarget'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ACTIVITY_MIN_DAYS, ACTIVITY_STALE_NOTICE_DAYS, ACTIVITY_WINDOW_DAYS } from '@/lib/activity'
import { daysBetween, formatDayRecent, todayISO } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import { cn } from '@/lib/utils'
import { ROUTES } from '@/routes/paths'
import { StageNotice } from '@/components/StageNotice'
import { targetSteps, type Step, type StepOrigin } from '@/components/targetSteps'
import { WARNING_BOX } from '@/components/targetText'
import { lowCarbs, lowFat, paceOf, type Recommendation } from '@/lib/recommendedTarget'
import { ACTIVITY_FACTOR, MEASURED_REST_FACTOR, type ActivityLevel, type DailyTarget, type TargetMode } from '@/lib/targets'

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
  // Fin de la etapa activa (null = sin fin) y las kcal que daría el perfil sin ella.
  periodEndsOn?: string | null
  comparisonKcal?: number
  // Lo que se puede hacer con el objetivo («Cambiar objetivo»).
  action?: ReactNode
  // Ruta para apuntar una medida cuando falta un % de grasa fiable.
  measurePath?: string
  // Oferta de pasar a Recomendado.
  offer?: ReactNode
  // La corrección de kcal aceptada, con su «Quitar».
  correction?: ReactNode
  // Falso al mirar el perfil de otra persona: «Salud» es la de quien mira y no se enlaza.
  ownProfile?: boolean
  // Falso si esa persona no comparte su progreso (#339): los pasos dicen su peso y su masa magra.
  showSteps?: boolean
}

const NBSP = ' '

export const ACTIVITY_UNAVAILABLE_TEXT = 'No se ha podido cargar tu actividad: se usa el nivel'
export const insufficientText = (days: number, level: string, own = true): string =>
  `Solo ${days} de los últimos ${ACTIVITY_WINDOW_DAYS} días tienen actividad válida (hacen falta ${ACTIVITY_MIN_DAYS}): se usa ${own ? 'tu' : 'su'} nivel «${level}».`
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
export function adjustmentText({ target, goalAdjustmentPct, mode, periodName, ownProfile = true }: TargetBreakdownProps): string {
  const your = ownProfile ? 'tu' : 'su'
  const digits = mode === 'recommended' && !periodName ? 0 : 1
  const rounded = Number(goalAdjustmentPct.toFixed(digits))
  const pct = rounded === 0 ? 'Sin ajuste' : `${rounded < 0 ? '−' : '+'}${formatDecimal(Math.abs(rounded), digits)}${NBSP}%`
  if (periodName) return `Manda la pauta de ${your} nutricionista: ${pct.toLowerCase()} sobre ${your} gasto`
  const pace = target.weightKg ? Math.abs(paceOf(target.tdeeKcal, target.kcal, target.weightKg)) : 0
  const paceText = pace >= 0.005 ? ` · ritmo estimado ${formatDecimal(pace, 2)}${NBSP}%/semana` : ''
  return `${pct} sobre ${your} gasto${paceText}`
}

// De dónde sale la basal y, si la actividad se midió, de cuántos días. El peso es el de tendencia a la fecha de la última
// medida, no el de esa medida: se dice, para que la masa magra cuadre.
export function basalSource({ target, measuredOn, bodyFatOn, ownProfile = true }: TargetBreakdownProps): string {
  const your = ownProfile ? 'tu' : 'su'
  const day = formatDayRecent(measuredOn, todayISO())
  const fatDay = formatDayRecent(bodyFatOn ?? measuredOn, todayISO())
  const weight = target.weightKg ? `${your} peso de tendencia (${formatDecimal(target.weightKg)} kg el ${day})` : `${your} peso (medida del ${day})`
  const basal =
    target.method === 'katch_mcardle' && target.leanMassKg !== null
      ? `Basal por ${your} masa magra de ${formatDecimal(target.leanMassKg)} kg: sale de ${weight} y del % de grasa del ${fatDay}.`
      : `Sin % de grasa: basal estimada con altura, edad y ${weight}.`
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
  stage: { Icon: ClipboardCheck, label: 'Etapa', tone: 'bg-foreground text-background' },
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
  // Lo que se abre desde aquí vuelve al perfil.
  const fromHere = backFrom(useLocation().pathname, 'Perfil')
  const { target } = props
  const { mode = 'manual', periodName, recommendation, periodEndsOn = null, comparisonKcal, measurePath, offer, correction, action, ownProfile = true, showSteps = true } = props
  const recommended = mode === 'recommended' && !periodName
  const Icon = periodName ? ClipboardCheck : recommended ? Calculator : SlidersHorizontal
  const badge = periodName ? `Etapa «${periodName}»` : recommended ? 'Recomendado' : 'Manual'
  // En Manual y con etapa. El Recomendado ya tiene el basal como suelo (y el redondeo podría fingir 1 kcal de menos).
  const belowBasal = !recommended && target.kcal < target.bmrKcal
  const [open, setOpen] = useState(false)
  const stepsId = useId()
  const your = ownProfile ? 'tu' : 'su'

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
            <strong>Por debajo de {your} basal.</strong> Son {formatDecimal(target.bmrKcal - target.kcal, 0)} kcal menos de las{' '}
            {formatDecimal(target.bmrKcal, 0)} que gasta {your} cuerpo en reposo. {ownProfile ? 'Coméntalo con tu' : 'Conviene comentarlo con el'} nutricionista{periodName ? '' : ownProfile ? ' o recorta menos' : ' o recortar menos'}.
          </p>
        </div>
      )}
      {!target.carbsClamped && lowCarbs(target.carbsG, target.weightKg) && (
        <div role="status" className={WARNING_BOX}>
          <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
          <p>
            <strong>Pocos hidratos</strong>: {target.carbsG} g al día, por debajo de lo habitual si {ownProfile ? 'entrenas. Coméntalo con tu' : 'entrena. Conviene comentarlo con el'} nutricionista.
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
              <Link to={measurePath} state={fromHere}>
                <Plus aria-hidden />
                Añadir una medida
              </Link>
            </Button>
          )}
        </div>
      )}
      {correction}
      {periodName && (
        <StageNotice endsOn={periodEndsOn}>
          {comparisonKcal !== undefined && `Después vuelve ${your} perfil: unas ${formatDecimal(comparisonKcal, 0)} kcal.`}
        </StageNotice>
      )}
      {action}
      {showSteps && (
        <div className="flex flex-col rounded-inner bg-secondary px-2.5 pb-3">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={stepsId}
            onClick={() => setOpen(!open)}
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
      )}
      {recommended && recommendation?.limits.includes('underweight') && (
        <p role="status" className="text-body">Con un IMC por debajo de 18,5 no recortamos: consulta a un profesional.</p>
      )}
      {recommended && recommendation?.suggestPause && (
        <p role="status" className="text-body">El recorte que cabe queda por debajo de 150 kcal: mejor mantener o hacer una pausa.</p>
      )}
      {target.activity.source === 'insufficient' && (
        <p role="status" className="text-label tabular-nums text-muted-foreground">
          {insufficientText(target.activity.days, ACTIVITY_LEVEL_LABEL[props.activityLevel], ownProfile)}{' '}
          {ownProfile && (
            <Link to={ROUTES.health} state={fromHere} className="text-primary underline">
              Ver Salud
            </Link>
          )}
        </p>
      )}
      {target.activity.source === 'measured' &&
        target.activity.lastDay !== null &&
        daysBetween(target.activity.lastDay, todayISO()) > ACTIVITY_STALE_NOTICE_DAYS && (
          <p role="status" className="text-label tabular-nums text-muted-foreground">
            {ownProfile
              ? staleActivityText(daysBetween(target.activity.lastDay, todayISO()))
              : `Actividad de hace ${daysBetween(target.activity.lastDay, todayISO())} días.`}{' '}
            {ownProfile && (
              <Link to={ROUTES.health} state={fromHere} className="text-primary underline">
                Ver Salud
              </Link>
            )}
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
        Es una orientación: manda la pauta de {your} nutricionista.
      </p>
    </Card>
  )
}
