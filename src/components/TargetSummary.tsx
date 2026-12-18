import { ChevronRight, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router'
import { PersonDot } from '@/components/PersonDot'
import { Card } from '@/components/ui/card'
import { ACTIVITY_MIN_DAYS, ACTIVITY_STALE_NOTICE_DAYS, ACTIVITY_WINDOW_DAYS } from '@/lib/activity'
import { daysBetween, formatDayRecent, todayISO } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import { cn } from '@/lib/utils'
import { ROUTES } from '@/routes/paths'
import { ACTIVITY_FACTOR, MEASURED_REST_FACTOR, type ActivityLevel, type DailyTarget, type TargetStatus } from '@/lib/targets'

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
  // Fase 43 E: kcal que suma (o resta) una propuesta de ajuste aceptada; 0 o ausente = sin corrección.
  kcalCorrection?: number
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

export function formulaTokens({ target, activityLevel, goalAdjustmentPct, kcalCorrection = 0 }: TargetBreakdownProps): FormulaToken[] {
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
  if (goalAdjustmentPct !== 0) {
    tokens.push(op(goalAdjustmentPct < 0 ? '−' : '+'), chip(`${formatDecimal(Math.abs(goalAdjustmentPct))}${NBSP}%`, 'objetivo'))
  }
  if (kcalCorrection !== 0) tokens.push(op(kcalCorrection < 0 ? '−' : '+'), chip(formatDecimal(Math.abs(kcalCorrection), 0), 'corrección'))
  tokens.push(op('='), { ...chip(formatDecimal(target.kcal, 0), 'kcal'), result: true })
  return tokens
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

function FormulaChip({ token }: { token: Extract<FormulaToken, { kind: 'chip' }> }) {
  return (
    <span
      className={cn(
        'flex min-w-0 flex-col items-center rounded-[10px] px-1 py-1.5 tabular-nums',
        token.result ? 'bg-primary text-primary-foreground' : 'bg-card',
      )}
    >
      <span className="text-[15px] leading-tight font-[750]">{token.value}</span>
      <span className={cn('text-[10.5px] leading-tight font-normal', token.result ? 'text-primary-foreground' : 'text-muted-foreground')}>
        {token.label}
      </span>
    </span>
  )
}

function Formula({ tokens }: { tokens: FormulaToken[] }) {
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
        <FormulaChip token={tokens[tokens.length - 1] as Extract<FormulaToken, { kind: 'chip' }>} />
      </span>
    </div>
  )
}

function MacroColumn({ value, label, min }: { value: number; label: string; min?: number }) {
  return (
    <div className="flex flex-col px-3 first:pl-0 last:pr-0 tabular-nums">
      <span className="text-[26px] leading-tight font-[750]">
        {value}
        <small className="text-label font-normal text-muted-foreground"> g</small>
      </span>
      <span className="text-label font-normal text-muted-foreground">{label}</span>
      {min !== undefined && <span className="text-label font-normal text-muted-foreground">mín. {min} g</span>}
    </div>
  )
}

export function TargetBreakdown(props: TargetBreakdownProps) {
  const { target } = props
  return (
    <Card>
      <div className="flex flex-col gap-0.5">
        <p className="text-label font-normal text-muted-foreground">
          Tu objetivo diario{props.periodName ? ` · etapa «${props.periodName}»` : ''}
        </p>
        <p className="text-[48px] leading-none font-[800] tracking-tight tabular-nums">
          {formatDecimal(target.kcal, 0)} <small className="text-[18px] font-normal tracking-normal text-muted-foreground">kcal</small>
        </p>
      </div>
      <div className="grid grid-cols-3 divide-x divide-border">
        <MacroColumn value={target.proteinG} label="proteína" min={target.proteinMinG} />
        <MacroColumn value={target.fatG} label="grasa" />
        <MacroColumn value={target.carbsG} label="hidratos" />
      </div>
      <div className="flex flex-col gap-3 rounded-inner bg-secondary px-2.5 py-3">
        <p className="text-body font-[650]">Cómo sale</p>
        <Formula tokens={formulaTokens(props)} />
        <p className="text-label font-normal text-muted-foreground">{basalSource(props)}</p>
      </div>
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
      <p className="text-label font-normal text-muted-foreground">
        Es una orientación: manda la pauta de tu nutricionista.
      </p>
    </Card>
  )
}
