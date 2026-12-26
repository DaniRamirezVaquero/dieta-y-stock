import { Apple, MapPin, Sun } from 'lucide-react'
import { Card, CardTitle } from '@/components/ui/card'
import { formatDayRecent } from '@/lib/dates'
import { formatDecimal, formatSigned } from '@/lib/decimal'
import { balanceWindow, SCALE_MIN_FULL_DAYS, SCALE_MIN_WEIGH_INS, type AfterOff, type Finding, type Findings, type ScaleReport, type WeightSummary } from '@/lib/progressBalance'
import { planPct, type DaysSummary, type PlanCount } from '@/lib/readerView'
import type { TrendPoint, WeeklyRate } from '@/lib/weightTrend'
import { BalanceChart } from './BalanceChart'

// Los pasos de solo lectura de «Cómo ha ido»: los cálculos vienen hechos de progressBalance.

const Small = ({ children }: { children: React.ReactNode }) => <p className="text-label font-normal text-muted-foreground">{children}</p>

const Big = ({ value, unit }: { value: string; unit: string }) => (
  <p className="whitespace-nowrap text-[40px] leading-none font-extrabold tracking-tight tabular-nums">
    {value}
    <small className="text-[17px] font-semibold text-muted-foreground"> {unit}</small>
  </p>
)

const Track = ({ pct }: { pct: number }) => (
  <span aria-hidden className="block h-2.5 overflow-hidden rounded-full bg-secondary">
    <i className="block h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
  </span>
)

function Row({ label, pct, value }: { label: string; pct: number; value: string }) {
  return (
    <div className="grid min-h-7 grid-cols-[104px_minmax(0,1fr)_58px] items-center gap-2.5 text-sm">
      <span className="[overflow-wrap:anywhere]">{label}</span>
      <Track pct={pct} />
      <b className="text-right tabular-nums">{value}</b>
    </div>
  )
}

// ---- 1. Peso ----

function weightTitle(summary: WeightSummary, today: string): string {
  const since = summary.wholeWindow ? 'en 4 semanas' : `desde el ${formatDayRecent(summary.sinceDay, today)}`
  if (summary.changeKg === 0) return `Tu peso se ha mantenido ${since}`
  return `Has ${summary.changeKg < 0 ? 'bajado' : 'subido'} ${formatDecimal(Math.abs(summary.changeKg), 1)} kg ${since}`
}

type WeightProps = { verdictTitle: string; summary: WeightSummary | null; rate: WeeklyRate; expectedKgPerWeek: number | null; points: TrendPoint[]; today: string; person: 1 | 2 }

export function WeightStep({ verdictTitle, summary, rate, expectedKgPerWeek, points, today, person }: WeightProps) {
  const { from } = balanceWindow(today)
  return (
    <>
      <Card>
        {summary ? (
          <>
            <h2 className="text-title text-balance">{weightTitle(summary, today)}</h2>
            <Big value={formatDecimal(summary.trendKg, 1)} unit="kg" />
            <Small>
              Tendencia. {summary.wholeWindow ? 'Hace 4 semanas' : `El ${formatDayRecent(summary.sinceDay, today)}`} era {formatDecimal(summary.sinceKg, 1)} kg.
            </Small>
          </>
        ) : (
          <h2 className="text-title text-balance">Aún no hay pesajes suficientes para comparar</h2>
        )}
        {rate.status === 'ok' ? (
          <p>
            <b>{verdictTitle}.</b> En las últimas 2 semanas vas a <b className="tabular-nums">{formatSigned(rate.kgPerWeek, 2)} kg por semana</b>
            {expectedKgPerWeek === null ? '.' : expectedKgPerWeek === 0 ? '; tu objetivo es mantenerte.' : `; tu objetivo espera unos ${formatSigned(expectedKgPerWeek, 2)}.`}
          </p>
        ) : (
          <p>Aún faltan pesajes para saber a qué ritmo vas.</p>
        )}
      </Card>
      {points.length > 0 && (
        <Card>
          <BalanceChart points={points} from={from} today={today} person={person} />
        </Card>
      )}
    </>
  )
}

// ---- 2. Plan ----

const countPct = (count: PlanCount) => planPct(count) ?? 0
const pctText = (count: PlanCount) => (count.meals === 0 ? '—' : `${countPct(count)} %`)

export function PlanStep({ summary }: { summary: DaysSummary }) {
  const { all, weekdays, weekend, meals } = summary
  if (all.meals === 0) {
    return (
      <Card>
        <h2 className="text-title text-balance">Aún no hay comidas apuntadas</h2>
        <p>Cuando apuntes lo que comes verás aquí cuánto has seguido el plan.</p>
      </Card>
    )
  }
  return (
    <>
      <Card>
        <h2 className="text-title text-balance">
          Has seguido el plan en {all.onPlan} de {all.meals} {all.meals === 1 ? 'comida' : 'comidas'}
        </h2>
        <Big value={String(countPct(all))} unit="%" />
        <Small>En las últimas 4 semanas.</Small>
        <Row label="Entre semana" pct={countPct(weekdays)} value={pctText(weekdays)} />
        <Row label="Fin de semana" pct={countPct(weekend)} value={pctText(weekend)} />
      </Card>
      <Card>
        <CardTitle>Por comida</CardTitle>
        {meals
          .filter((row) => row.all.meals > 0)
          .map((row) => (
            <Row key={row.meal} label={row.label} pct={countPct(row.all)} value={`${row.all.onPlan}/${row.all.meals}`} />
          ))}
        <Small>Las comidas libres y las que no apuntaste no cuentan.</Small>
      </Card>
    </>
  )
}

// ---- 3. Patrones ----

const FINDING_ICON: Record<Finding['kind'], typeof Sun> = { weekend: Sun, meal: Apple, eatingOut: MapPin }

export function PatternsStep({ findings }: { findings: Findings }) {
  return (
    <>
      <h2 className="text-section">Lo que se repite</h2>
      {findings.status === 'short' ? (
        <Card>
          <p className="font-bold">Aún no hay datos.</p>
          <Small>
            Hacen falta al menos 7 días con comidas apuntadas; llevas {findings.mealDays}.
          </Small>
        </Card>
      ) : findings.items.length === 0 ? (
        <Card>
          <p>No hay nada que se repita de forma clara en estas 4 semanas.</p>
        </Card>
      ) : (
        findings.items.map((item) => {
          const Icon = FINDING_ICON[item.kind]
          return (
            <Card key={item.kind} className="flex-row items-start gap-2.5">
              <Icon className="mt-0.5 size-5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden />
              <div className="flex min-w-0 flex-col gap-1">
                <p className="font-bold">{item.title}</p>
                <Small>{item.detail}</Small>
              </div>
            </Card>
          )
        })
      )}
    </>
  )
}

// ---- 4. Báscula y comida ----

function Stat({ label, after }: { label: string; after: AfterOff }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-inner bg-secondary p-2.5">
      <span className="text-label font-normal text-muted-foreground">{label}</span>
      <b className="text-[21px] tabular-nums">{formatSigned(after.kg, 1)} kg</b>
      <span className="text-label font-normal text-muted-foreground">{formatSigned(after.kg, 1).startsWith('−') ? 'bajo' : 'sobre'} tu tendencia</span>
    </div>
  )
}

function AfterCard({ report }: { report: Extract<ScaleReport, { status: 'ok' }> }) {
  const { nextDay, thirdDay, transit } = report
  const samples = nextDay?.samples ?? thirdDay?.samples
  return (
    <Card>
      <CardTitle>Después de salirte del plan</CardTitle>
      {!nextDay && !thirdDay ? (
        <p>Aún no hay bastantes días fuera del plan con pesaje después para decir nada.</p>
      ) : (
        <>
          <div className="flex gap-2">
            {nextDay && <Stat label="A la mañana siguiente" after={nextDay} />}
            {thirdDay && <Stat label="Tres días después" after={thirdDay} />}
          </div>
          {transit ? (
            <p>
              Esa subida es casi toda <b>agua y comida en tránsito</b>: en tu caso se va en unos 3 días.
            </p>
          ) : (
            <p>El peso de un día cambia por muchas cosas; para saber cómo vas, fíate de la tendencia.</p>
          )}
          <Small>
            De {samples} {samples === 1 ? 'día' : 'días'} fuera del plan con pesaje después. Es solo una pista.
          </Small>
        </>
      )}
    </Card>
  )
}

const WEEK_GRID = 'grid grid-cols-[96px_minmax(0,1fr)_62px] items-center gap-2.5'

export function ScaleStep({ report, today, person }: { report: ScaleReport; today: string; person: 1 | 2 }) {
  if (report.status === 'short') {
    const bar = (value: number, needed: number) => Math.min(100, Math.round((value / needed) * 100))
    return (
      <Card>
        <h2 className="text-title text-balance">Aún no puedo cruzar tu báscula con lo que comes</h2>
        <p>Hacen falta más pesajes y más días con todo apuntado. En estas 4 semanas hay:</p>
        <Row label="Pesajes" pct={bar(report.weighIns, SCALE_MIN_WEIGH_INS)} value={`${report.weighIns}/${SCALE_MIN_WEIGH_INS}`} />
        <Row label="Días completos" pct={bar(report.fullDays, SCALE_MIN_FULL_DAYS)} value={`${report.fullDays}/${SCALE_MIN_FULL_DAYS}`} />
        <Small>Pésate por las mañanas y apunta las comidas; la próxima vez habrá más.</Small>
      </Card>
    )
  }
  return (
    <>
      <Card>
        <h2 className="text-title text-balance">Tu báscula y lo que comes</h2>
        <BalanceChart points={report.points} from={balanceWindow(today).from} today={today} person={person} offDays={report.offDays} />
      </Card>
      <AfterCard report={report} />
      <Card>
        <CardTitle>Semana a semana</CardTitle>
        <div aria-hidden className={`${WEEK_GRID} text-label font-normal text-muted-foreground`}>
          <span>Semana</span>
          <span>Según el plan</span>
          <span className="text-right">Tendencia</span>
        </div>
        <ul className="flex flex-col gap-1">
          {report.weeks.map((week) => (
            <li key={week.from} className={`${WEEK_GRID} min-h-[30px] text-[13.5px]`}>
              <span>{week.label}</span>
              <span className="flex items-center gap-2">
                <span className="grow">
                  <Track pct={week.pct ?? 0} />
                </span>
                <span className="w-9 shrink-0 text-label font-normal text-muted-foreground tabular-nums">
                  <span className="sr-only">Según el plan: </span>
                  {week.pct === null ? '—' : `${week.pct} %`}
                </span>
              </span>
              <b className="text-right whitespace-nowrap tabular-nums">
                <span className="sr-only">Tendencia: </span>
                {week.changeKg === null ? '—' : `${formatSigned(week.changeKg, 1)} kg`}
              </b>
            </li>
          ))}
        </ul>
        {report.weeksText && <p>{report.weeksText}</p>}
      </Card>
    </>
  )
}
