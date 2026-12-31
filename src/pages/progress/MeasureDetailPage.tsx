import { Camera } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { BackLink } from '@/components/BackLink'
import { useAuth } from '@/auth/useAuth'
import { MeasureDetailSkeleton } from '@/components/screenSkeletons'
import { NativeSelect } from '@/components/NativeSelect'
import { PageHeader } from '@/components/PageHeader'
import { Segmented } from '@/components/Segmented'
import { Card } from '@/components/ui/card'
import { formatDayRecent, todayISO } from '@/lib/dates'
import { canSeeProgress } from '@/lib/household'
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
import { PERSON_PARAM, photosPath, progressPath, ROUTES } from '@/routes/paths'
import { ChangeChip } from './MeasureCards'
import { MeasureChart } from './MeasureChart'
import { useProgressData } from './useProgressData'
import { usePhotos } from './usePhotos'
import { PlanLoadError } from '@/pages/plan/PlanLoadError'

const MODES: ReadonlyArray<{ value: CompareMode; label: string }> = [
  { value: 'previous', label: 'Anterior' },
  { value: 'first', label: 'Primera' },
  { value: 'other', label: 'Otra fecha' },
]

// Derecho − izquierdo (en valor absoluto) de cada día que trae los dos lados, de más antiguo a más nuevo.
function pairDiffs(right: SeriesPoint[], left: SeriesPoint[]): Array<{ day: string; diff: number }> {
  const leftByDay = new Map(left.map((point) => [point.day, point.value]))
  return right.flatMap((point) => {
    const other = leftByDay.get(point.day)
    return other === undefined ? [] : [{ day: point.day, diff: Math.round(Math.abs(point.value - other) * 10) / 10 }]
  })
}

const unitText = (metric: MetricDef) => (metric.unit === 'nivel' ? '' : ` ${metric.unit}`)
const valueText = (metric: MetricDef, value: number) => `${formatDecimal(value, metric.digits)}${unitText(metric)}`

type DetailProps = { metric: MetricDef; householdId: string; userId: string; canSeePhotos: boolean; measurements: Measurement[]; profile: Profile | null; name: string; person: 1 | 2 }

function CompareValues({ metric, result, today }: { metric: MetricDef; result: NonNullable<ReturnType<typeof compareLast>>; today: string }) {
  return (
    <>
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
      <p className="col-span-2 flex items-center gap-2 pt-1">
        <span className="text-label font-normal text-muted-foreground">Cambio</span>
        <ChangeChip change={result.change} />
      </p>
    </>
  )
}

function Comparison({ metric, points, second, goal, today }: { metric: MetricDef; points: SeriesPoint[]; second: SeriesPoint[]; goal: Profile['goal'] | null; today: string }) {
  const [mode, setMode] = useState<CompareMode>('previous')
  const [otherDay, setOtherDay] = useState('')
  // Las fechas con medida, salvo la última (con ella misma no hay nada que comparar).
  const dates = points.slice(0, -1).map((point) => point.day).reverse()
  const chosen = otherDay && dates.includes(otherDay) ? otherDay : (dates[0] ?? '')
  const result = compareLast(points, metric, goal, mode, mode === 'other' ? chosen : undefined)
  const resultSecond = second.length > 0 ? compareLast(second, metric, goal, mode, mode === 'other' ? chosen : undefined) : null
  const pair = metric.pairField !== undefined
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
      {result && (
        <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1">
          {pair && <p className="col-span-2 text-label">Derecho</p>}
          <CompareValues metric={metric} result={result} today={today} />
          {pair && resultSecond && (
            <>
              <p className="col-span-2 border-t border-border pt-2 text-label">Izquierdo</p>
              <CompareValues metric={metric} result={resultSecond} today={today} />
            </>
          )}
          {metric.noise !== null && (
            <p className="col-span-2 text-label font-normal text-muted-foreground">
              Menos de {metric.noise} {metric.changeUnit === 'pt' ? 'puntos' : metric.changeUnit} entra en el margen de medida: se pinta neutro.
            </p>
          )}
        </div>
      )}
    </Card>
  )
}

function DetailContent({ metric, householdId, userId, canSeePhotos, measurements, profile, name, person }: DetailProps) {
  const { state: photoState } = usePhotos(householdId, userId, canSeePhotos)
  const photoDays = new Set(photoState.status === 'ready' ? photoState.photos.map((photo) => photo.takenOn) : [])
  const [period, setPeriod] = useState<ChartPeriod>('3m')
  const today = todayISO()
  const all = useMemo(() => metricSeries(measurements, metric), [measurements, metric])
  const second = useMemo(() => metricSeries(measurements, metric, 'second'), [measurements, metric])
  const revisions = useMemo(() => revisionDays(measurements, metric), [measurements, metric])
  const from = periodStart(period, today)
  const shown = from === null ? all : all.filter((point) => point.day >= from)
  const shownSecond = from === null ? second : second.filter((point) => point.day >= from)
  const lastPair = pairDiffs(all, second).at(-1)
  const secondByDay = new Map(second.map((point) => [point.day, point.value]))
  const goal = profile?.goal ?? null
  const history = [...all].reverse()
  const notes = new Map(measurements.map((item) => [item.id, item.notes]))

  return (
    <>
      <BackLink to={progressPath(userId)} label="Progreso" />
      <PageHeader
        title={metric.title}
        subtitle={`${GROUP_TITLE[metric.group]} · ${name}`}
        person={person}
      />
      <div className="flex flex-col gap-3">
        {all.length === 0 && second.length === 0 ? (
          <Card>
            <p className="text-body text-muted-foreground">Aún no hay medidas.</p>
          </Card>
        ) : (
          <>
            <Card>
              <Segmented label="Periodo" options={PERIOD_OPTIONS} value={period} onChange={setPeriod} />
              <MeasureChart metric={metric} points={shown} second={shownSecond} revisions={revisions} today={today} name={name} person={person} />
              {metric.pairField && (
                <>
                  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-label font-normal text-muted-foreground">
                    <li className="flex items-center gap-1.5">
                      <span aria-hidden className="h-0 w-5 border-t-[3px] border-solid border-foreground" />
                      Derecho
                    </li>
                    <li className="flex items-center gap-1.5">
                      <span aria-hidden className="h-0 w-5 border-t-[3px] border-dashed border-foreground" />
                      Izquierdo
                    </li>
                  </ul>
                  {lastPair && (
                    <p className="flex flex-wrap items-baseline justify-between gap-x-3 border-t border-border pt-2">
                      <span className="text-label">Diferencia D − I</span>
                      <span className="text-quantity tabular-nums">
                        {formatDecimal(lastPair.diff, metric.digits)}
                        <small className="text-[12px] font-semibold tracking-normal text-muted-foreground"> cm</small>
                      </span>
                      <span className="basis-full text-label font-normal text-muted-foreground">El {formatDayRecent(lastPair.day, today)}</span>
                    </p>
                  )}
                </>
              )}
              {seriesSegments(shown, revisions).length > 1 && (
                <p className="text-label font-normal text-muted-foreground">El hueco es una revisión sin medir.</p>
              )}
            </Card>
            {all.length > 1 && (
              <>
                <h2 className="pt-[18px] text-section">Comparar</h2>
                <Comparison key={metric.id} metric={metric} points={all} second={second} goal={goal} today={today} />
              </>
            )}
            <h2 className="pt-[18px] text-section">Historial</h2>
            <Card>
              <ul className="flex flex-col divide-y divide-border">
                  {history.map((point, index) => {
                    const before = history[index + 1]
                    return (
                      <li key={point.id} className="flex min-h-14 items-center justify-between gap-3 py-1.5">
                        <span className="flex min-w-0 flex-col">
                          <span className="text-body font-[650]">{formatDayRecent(point.day, today)}</span>
                          {index === 0 && <span className="text-label font-normal text-muted-foreground">Última</span>}
                          {notes.get(point.id) && (
                            <span className="text-label font-normal text-muted-foreground [overflow-wrap:anywhere]">{notes.get(point.id)}</span>
                          )}
                        </span>
                        <span className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 tabular-nums">
                          {photoDays.has(point.day) && (
                            <Link
                              to={photosPath({ day: point.day })}
                              className="inline-flex min-h-11 items-center gap-1 rounded-control px-1 text-label font-normal text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
                            >
                              <Camera className="size-4" strokeWidth={1.9} aria-hidden />
                              Fotos
                            </Link>
                          )}
                          {before && <ChangeChip change={changeBetween(metric, before.value, point.value, goal)} />}
                          <b className="min-w-16 text-right whitespace-nowrap">
                            {metric.pairField ? (
                              <>
                                <span className="mr-0.5 text-[12px] font-semibold text-muted-foreground">D</span>
                                {formatDecimal(point.value, metric.digits)}
                                {secondByDay.has(point.day) && (
                                  <>
                                    <span className="mr-0.5 ml-2 text-[12px] font-semibold text-muted-foreground">I</span>
                                    {formatDecimal(secondByDay.get(point.day) ?? 0, metric.digits)}
                                  </>
                                )}
                              </>
                            ) : (
                              valueText(metric, point.value)
                            )}
                          </b>
                        </span>
                      </li>
                    )
                  })}
                </ul>
            </Card>
            <p className="text-center text-label font-normal text-muted-foreground">Para corregir una medida, usa el historial de medidas de Progreso.</p>
          </>
        )}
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
  const { state, retry } = useProgressData(householdId, userId)
  const metric = metricById(metricId)
  if (auth.status !== 'signedIn' || !auth.membership) return null
  if (!metric) return <Navigate to={progressPath(userId)} replace />
  if (state.status === 'loading') {
    return (
      <>
        <BackLink to={progressPath(userId)} label="Progreso" />
        <PageHeader
          title={metric.title}
        />
        <MeasureDetailSkeleton />
      </>
    )
  }
  if (state.status === 'failed') {
    return (
      <PlanLoadError message="No hemos podido cargar la medida. Vuelve a intentarlo en un momento." onRetry={retry} />
    )
  }
  const member = state.members.find((item) => item.userId === userId)
  if (!member) return <Navigate to={ROUTES.more} replace />
  if (!canSeeProgress(member, auth.session.user.id)) return <Navigate to={progressPath()} replace />
  return (
    <DetailContent
      key={`${userId}-${metric.id}`}
      metric={metric}
      householdId={auth.membership.householdId}
      userId={userId}
      canSeePhotos={userId === auth.session.user.id}
      measurements={state.measurements}
      profile={state.profile}
      name={member.displayName}
      person={member.color === 'p2' ? 2 : 1}
    />
  )
}
