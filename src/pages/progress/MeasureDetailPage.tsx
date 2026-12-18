import { ArrowLeft } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { Loading } from '@/components/Loading'
import { NativeSelect } from '@/components/NativeSelect'
import { PageHeader } from '@/components/PageHeader'
import { Segmented } from '@/components/Segmented'
import { Card } from '@/components/ui/card'
import { formatDayRecent, todayISO } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import {
  changeBetween,
  compareLast,
  GROUP_TITLE,
  metricById,
  metricSeries,
  periodStart,
  PERIOD_OPTIONS,
  revisionDays,
  seriesSegments,
  type ChartPeriod,
  type CompareMode,
  type MetricDef,
  type SeriesPoint,
} from '@/lib/measureStats'
import type { Measurement, Profile } from '@/lib/profiles'
import { PERSON_PARAM, progressPath, ROUTES } from '@/routes/paths'
import { ChangeChip } from './MeasureCards'
import { MeasureChart } from './MeasureChart'
import { useProgressData } from './useProgressData'

const MODES: ReadonlyArray<{ value: CompareMode; label: string }> = [
  { value: 'previous', label: 'Anterior' },
  { value: 'first', label: 'Primera' },
  { value: 'other', label: 'Otra fecha' },
]

const unitText = (metric: MetricDef) => (metric.unit === 'nivel' ? '' : ` ${metric.unit}`)
const valueText = (metric: MetricDef, value: number) => `${formatDecimal(value, metric.digits)}${unitText(metric)}`

type DetailProps = { metric: MetricDef; userId: string; measurements: Measurement[]; profile: Profile | null; name: string; person: 1 | 2 }

function Comparison({ metric, points, goal, today }: { metric: MetricDef; points: SeriesPoint[]; goal: Profile['goal'] | null; today: string }) {
  const [mode, setMode] = useState<CompareMode>('previous')
  const [otherDay, setOtherDay] = useState('')
  // Las fechas con medida, salvo la última (con ella misma no hay nada que comparar).
  const dates = points.slice(0, -1).map((point) => point.day).reverse()
  const chosen = otherDay && dates.includes(otherDay) ? otherDay : (dates[0] ?? '')
  const result = compareLast(points, metric, goal, mode, mode === 'other' ? chosen : undefined)
  return (
    <Card>
      <Segmented label="Comparar con" options={MODES} value={mode} onChange={setMode} />
      {mode === 'other' && dates.length > 0 && (
        <NativeSelect
          label="Fecha"
          value={chosen}
          onChange={setOtherDay}
          options={dates.map((day) => ({ value: day, label: formatDayRecent(day, today) }))}
        />
      )}
      {result ? (
        <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1">
          <p className="tabular-nums">
            <span className="text-label font-normal text-muted-foreground">{formatDayRecent(result.from.day, today)}</span>
            <br />
            <b>{valueText(metric, result.from.value)}</b>
          </p>
          <p className="text-right tabular-nums">
            <span className="text-label font-normal text-muted-foreground">{formatDayRecent(result.to.day, today)}</span>
            <br />
            <b>{valueText(metric, result.to.value)}</b>
          </p>
          <p className="col-span-2 flex items-center gap-2 border-t border-border pt-2">
            <span className="text-label font-normal text-muted-foreground">Cambio</span>
            <ChangeChip change={result.change} />
          </p>
          {metric.noise !== null && (
            <p className="col-span-2 text-label font-normal text-muted-foreground">
              Menos de {metric.noise} {metric.changeUnit === 'pt' ? 'puntos' : metric.changeUnit} entra en el margen de medida: se pinta neutro.
            </p>
          )}
        </div>
      ) : (
        <p className="text-body text-muted-foreground">Aún no hay con qué comparar: hace falta otra medida.</p>
      )}
    </Card>
  )
}

function DetailContent({ metric, userId, measurements, profile, name, person }: DetailProps) {
  const [period, setPeriod] = useState<ChartPeriod>('3m')
  const today = todayISO()
  const all = useMemo(() => metricSeries(measurements, metric), [measurements, metric])
  const revisions = useMemo(() => revisionDays(measurements, metric), [measurements, metric])
  const from = periodStart(period, today)
  const shown = from === null ? all : all.filter((point) => point.day >= from)
  const goal = profile?.goal ?? null
  const history = [...all].reverse()

  return (
    <>
      <PageHeader
        title={metric.title}
        subtitle={`${GROUP_TITLE[metric.group]} · ${name}`}
        person={person}
        action={
          <Link
            to={progressPath(userId)}
            aria-label="Volver a Progreso"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-control border border-border bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
          >
            <ArrowLeft className="size-5" strokeWidth={1.9} aria-hidden />
          </Link>
        }
      />
      <div className="flex flex-col gap-3">
        <Card>
          <Segmented label="Periodo" options={PERIOD_OPTIONS} value={period} onChange={setPeriod} />
          <MeasureChart metric={metric} points={shown} revisions={revisions} today={today} name={name} person={person} />
          {seriesSegments(shown, revisions).length > 1 && (
            <p className="text-label font-normal text-muted-foreground">El hueco es una revisión sin medir.</p>
          )}
        </Card>
        <h2 className="pt-[18px] text-section">Comparar</h2>
        <Comparison key={metric.id} metric={metric} points={all} goal={goal} today={today} />
        <h2 className="pt-[18px] text-section">Historial</h2>
        <Card>
          {history.length === 0 ? (
            <p className="text-body text-muted-foreground">Aún no hay medidas.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {history.map((point, index) => {
                const before = history[index + 1]
                return (
                  <li key={point.id} className="flex min-h-14 items-center justify-between gap-3 py-1.5">
                    <span className="flex min-w-0 flex-col">
                      <span className="text-body font-[650]">{formatDayRecent(point.day, today)}</span>
                      {index === 0 && <span className="text-label font-normal text-muted-foreground">Última</span>}
                    </span>
                    <span className="flex items-center gap-2 tabular-nums">
                      {before && <ChangeChip change={changeBetween(metric, before.value, point.value, goal)} />}
                      <b className="min-w-16 text-right whitespace-nowrap">{valueText(metric, point.value)}</b>
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
        <p className="text-center text-label font-normal text-muted-foreground">Para corregir una medida, usa el historial de medidas de Progreso.</p>
      </div>
    </>
  )
}

export function MeasureDetailPage() {
  const auth = useAuth()
  const { metric: metricId = '' } = useParams()
  const [params] = useSearchParams()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const userId = params.get(PERSON_PARAM) ?? (auth.status === 'signedIn' ? auth.session.user.id : '')
  const { state } = useProgressData(householdId, userId)
  const metric = metricById(metricId)
  if (auth.status !== 'signedIn' || !auth.membership) return null
  if (!metric) return <Navigate to={progressPath(userId)} replace />
  if (state.status === 'loading') return <Loading />
  if (state.status === 'failed') {
    return (
      <p role="alert" className="text-body text-destructive">
        No hemos podido cargar la medida. Vuelve a intentarlo en un momento.
      </p>
    )
  }
  const member = state.members.find((item) => item.userId === userId)
  if (!member) return <Navigate to={ROUTES.more} replace />
  return (
    <DetailContent
      key={`${userId}-${metric.id}`}
      metric={metric}
      userId={userId}
      measurements={state.measurements}
      profile={state.profile}
      name={member.displayName}
      person={member.color === 'p2' ? 2 : 1}
    />
  )
}
