import { Check, ChefHat, CircleDashed, MapPin, RotateCw, Utensils } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { FoodProgressSkeleton } from '@/components/screenSkeletons'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import type { DailyActivity } from '@/lib/activity'
import { formatDateRange } from '@/lib/dates'
import { buildFoodReport, FOOD_PERIOD_DAYS, lowProtein, num, type FoodPeriod, type FoodReport, type PatternKind } from '@/lib/foodProgress'
import { loadFoodRange } from '@/lib/foodProgressData'
import type { RangeLoad } from '@/lib/mealRangeLoad'
import { countShakeDays } from '@/lib/proteinWeek'
import { fetchShakeDays } from '@/lib/proteinWeekData'
import { cn } from '@/lib/utils'
import { ProteinChart, Spark } from './FoodCharts'

const PERIODS: ReadonlyArray<{ value: FoodPeriod; label: string }> = [
  { value: 'week', label: '7 días' },
  { value: 'month', label: '4 semanas' },
]
const PATTERN_ICON: Record<PatternKind, typeof MapPin> = { low: MapPin, plan: Utensils, incomplete: CircleDashed, ok: Check }
const plural = (count: number, one: string, many: string) => (count === 1 ? `${count} ${one}` : `${count} ${many}`)

type Props = {
  householdId: string
  userId: string
  name: string
  // Falso al mirar la comida de otra persona: no se le pide a quien mira que la apunte.
  own?: boolean
  person: 1 | 2
  today: string
  activity: DailyActivity[] | null
  // El alimento del batido de la persona; con él se cuentan los días en que lo tomó.
  shakeFoodId?: string | null
}

type State = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; range: RangeLoad }

// Pestaña «Comida» de «Progreso» (fase 38 dentro de la 43): lo comido en 7 días o 4 semanas, solo con los días completos.
export function FoodTab({ householdId, userId, name, own = true, person, today, activity, shakeFoodId = null }: Props) {
  const [period, setPeriod] = useState<FoodPeriod>('week')
  const [state, setState] = useState<State>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  // La hora a la que se mira: fija mientras la pestaña está abierta (de ella depende qué comidas libres ya cuentan).
  const [now] = useState(() => new Date())

  useEffect(() => {
    let active = true
    void loadFoodRange(householdId, today).then((result) => {
      if (active) setState(result.error ? { status: 'failed' } : { status: 'ready', range: result.data })
    })
    return () => {
      active = false
    }
  }, [householdId, today, attempt])

  const report = useMemo(
    () =>
      state.status === 'ready'
        ? buildFoodReport({ ...state.range, activity, userId, today, period, now })
        : null,
    [state, activity, userId, today, period, now],
  )

  const [stockShakes, setStockShakes] = useState<string[]>([])
  const from = report?.from
  const to = report?.to
  useEffect(() => {
    if (!shakeFoodId || !from || !to) return
    let active = true
    // Si falla, se cuentan solo los batidos que quedaron en la confirmación.
    void fetchShakeDays(householdId, userId, shakeFoodId, from, to).then((result) => {
      if (active) setStockShakes(result.data ?? [])
    })
    return () => {
      active = false
    }
  }, [householdId, userId, shakeFoodId, from, to])
  const shakes =
    state.status === 'ready' && report
      ? countShakeDays({ confirmations: state.range.confirmations, shakeDays: stockShakes, userId, shakeFoodId, from: report.from, to: report.to })
      : 0

  return (
    <>
      <Segmented label="Periodo" options={PERIODS} value={period} onChange={setPeriod} />
      {state.status === 'loading' && <FoodProgressSkeleton />}
      {state.status === 'failed' && (
        <Card>
          <p role="alert" className="text-body text-destructive">
            No hemos podido cargar lo comido. Vuelve a intentarlo en un momento.
          </p>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => {
              setState({ status: 'loading' })
              setAttempt((current) => current + 1)
            }}
          >
            <RotateCw aria-hidden />
            Reintentar
          </Button>
        </Card>
      )}
      {report && (
        <FoodReportView report={report} own={own} name={name} person={person} period={period} shakes={shakeFoodId !== null || shakes > 0 ? shakes : null} />
      )}
    </>
  )
}

function FoodReportView({ report, own, name, person, period, shakes }: { report: FoodReport; own: boolean; name: string; person: 1 | 2; period: FoodPeriod; shakes: number | null }) {
  const { averages, target, completeCount } = report
  const range = formatDateRange(report.from, report.to)
  const dense = period === 'month'
  if (completeCount === 0 || !averages || !target) {
    return (
      <Card>
        <h2 className="text-section">Proteína</h2>
        <p className="text-label font-normal text-muted-foreground">{range}</p>
        <p className="text-body text-muted-foreground">
          {report.incompleteDays.length > 0
            ? `Aún no hay días completos: ${plural(report.incompleteDays.length, 'día tiene', 'días tienen')} comidas sin apuntar. ${own ? 'Apunta lo comido en «Pendientes» y aquí saldrá la media.' : 'Cuando esté apuntado lo comido, aquí saldrá la media.'}`
            : `Aún no hay días completos en este periodo. Cuando ${own ? 'confirmes' : 'se confirmen'} todas las comidas de un día, saldrá aquí.`}
        </p>
      </Card>
    )
  }
  const lows = report.days.filter((day) => day.state === 'complete' && day.eaten && lowProtein(day.eaten.protein, target.proteinG)).length
  const minShown = Math.round(target.proteinMinG) < Math.round(target.proteinG)
  const incomplete = report.incompleteDays.length
  return (
    <>
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
          <div>
            <h2 className="text-section">Proteína</h2>
            <p className="text-label font-normal text-muted-foreground">
              {range} · {plural(completeCount, 'día completo', 'días completos')}
            </p>
          </div>
          <p className="whitespace-nowrap text-[30px] leading-none font-extrabold tracking-tight tabular-nums">
            {num(averages.protein)}
            <small className="text-[13px] font-semibold text-muted-foreground"> g de media</small>
          </p>
        </div>
        {shakes !== null && (
          <p className="text-label font-normal text-muted-foreground tabular-nums">
            Con batido {shakes} de {FOOD_PERIOD_DAYS[period]} días
          </p>
        )}
        <ProteinChart
          days={report.days}
          target={target}
          person={person}
          dense={dense}
          ariaLabel={`Proteína de ${name}, ${range}, frente a un objetivo de ${num(target.proteinG)} g${minShown ? ` y un mínimo de ${num(target.proteinMinG)} g` : ''}; ${plural(lows, 'día por debajo del objetivo', 'días por debajo del objetivo')}${incomplete > 0 ? ` y ${plural(incomplete, 'día incompleto', 'días incompletos')}` : ''}`}
        />
        <ul className="flex flex-wrap gap-x-3.5 gap-y-1 text-label font-normal text-muted-foreground">
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden className="w-[18px] border-t-2 border-dashed border-foreground" />
            Objetivo {num(target.proteinG)} g
          </li>
          {minShown && (
            <li className="inline-flex items-center gap-1.5">
              <span aria-hidden className="w-[18px] border-t-2 border-dotted border-muted-foreground" />
              Mínimo {num(target.proteinMinG)} g
            </li>
          )}
          {incomplete > 0 && (
            <li className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-3 rounded-[3px] border border-dashed border-muted-foreground bg-secondary" />
              Incompleto (fuera de la media)
            </li>
          )}
        </ul>
      </Card>

      <Card>
        <h2 className="text-section">Kcal, hidratos y grasa</h2>
        <p className="text-label font-normal text-muted-foreground">Medias de los días completos; la línea es el objetivo.</p>
        {(
          [
            { macro: 'kcal', label: 'Kcal', reference: target.kcal, unit: 'kcal' },
            { macro: 'carbs', label: 'Hidratos', reference: target.carbsG, unit: 'g' },
            { macro: 'fat', label: 'Grasa', reference: target.fatG, unit: 'g' },
          ] as const
        ).map((row) => (
          <div key={row.macro} className="grid min-h-10 grid-cols-[68px_96px_1fr] items-center gap-2.5">
            <span className="text-[14.5px] font-semibold">{row.label}</span>
            <Spark days={report.days} macro={row.macro} reference={row.reference} person={person} />
            <span className="text-right tabular-nums">
              <b>{num(averages[row.macro])}</b>
              <span className="text-label font-normal text-muted-foreground"> / {num(row.reference)} {row.unit}</span>
            </span>
          </div>
        ))}
        <p className="text-label font-normal text-muted-foreground">Hidratos y grasa solo informan: un día de ±10 g de grasa no importa.</p>
      </Card>

      <Card>
        <h2 className="text-section">Días con poca proteína</h2>
        <ul className="flex flex-col gap-2.5">
          {report.patterns.map((pattern, index) => {
            const Icon = PATTERN_ICON[pattern.kind]
            return (
              <li key={index} className="flex items-start gap-2.5 text-[14px]">
                <Icon className="mt-0.5 size-[18px] shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
                <span>{pattern.parts.map((part, at) => (part.bold ? <b key={at}>{part.text}</b> : <span key={at}>{part.text}</span>))}</span>
              </li>
            )
          })}
        </ul>
      </Card>

      {report.meals.length > 0 && (
        <Card>
          <h2 className="flex items-center gap-2 text-section">
            <ChefHat className="size-[18px] text-muted-foreground" strokeWidth={1.9} aria-hidden />
            De dónde sale la proteína
          </h2>
          <p className="text-label font-normal text-muted-foreground">Media por comida, días completos</p>
          {report.meals.map((meal) => (
            <div key={meal.meal} className="grid min-h-8 grid-cols-[104px_1fr_48px] items-center gap-2.5">
              <span className="text-[13.5px]">{meal.label}</span>
              <span className="block h-2.5 overflow-hidden rounded-full bg-secondary">
                <i className={cn('block h-full rounded-full', person === 1 ? 'bg-person-1' : 'bg-person-2')} style={{ width: `${meal.pct}%` }} />
              </span>
              <span className="text-right text-[14.5px] font-semibold tabular-nums">{num(meal.grams)} g</span>
            </div>
          ))}
        </Card>
      )}
    </>
  )
}
