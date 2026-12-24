import { ChevronRight } from 'lucide-react'
import { bodyChange, bodyHeadline, daysSummary, detailLimitText, offPlanItems, periodText, planHeadline } from '@/lib/readerView'
import { cn } from '@/lib/utils'
import { FeedbackCard } from '../shared/FeedbackCard'
import { BodyPanel } from './BodySummary'
import { DayMatrix, type MatrixConfig } from './DayMatrix'
import { Header } from './Header'
import { OffPlanList } from './OffPlan'
import { WeekendCompare } from './WeekendCompare'
import type { ScreenProps } from './types'
import { Card, CardTitle, Empty, FOCUS, Legend, Muted } from './ui'

const TIMELINE: MatrixConfig = { meals: 'stack', kcal: { height: 126, base: 74, k: 0.13 }, protein: false, mealRow: 0, extraRow: 0, weight: 92, summary: false, labelWidth: 84 }
const TOP = 3

// Tablet horizontal: cuerpo, día a día, fin de semana y lo que más sumó, en una pantalla.
export function ResumenScreen({ report, go, scope, onList }: ScreenProps & { onList: () => void }) {
  const summary = daysSummary(report)
  const items = offPlanItems(report.days)
  const lines = [bodyHeadline(bodyChange(report)), planHeadline(summary)]
  const sub = [periodText(report), detailLimitText(report)].filter(Boolean).join('. ')
  return (
    <>
      <Header report={report} lines={lines.some(Boolean) ? lines : [`Resumen de ${report.person.name}`]} sub={sub} scope={scope} />
      <div className="grid grid-cols-1 gap-3.5 min-[1150px]:grid-cols-[276px_minmax(0,1fr)]">
        <BodyPanel report={report} />
        {report.days.length === 0 ? (
          <Empty title="Aún no hay días que mostrar" text={`Cuando ${report.person.name} importe su dieta y registre comidas, verás aquí qué comió cada día y qué se salió del plan.`} />
        ) : (
          <Card className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <CardTitle>Comidas, kcal y peso, día a día</CardTitle>
              <Muted>Toca un día para ver qué comió</Muted>
            </div>
            <DayMatrix report={report} config={TIMELINE} selected={null} onPick={(date) => go('dias', date)} />
            <Legend unrecorded="Día con comidas sin registrar" />
          </Card>
        )}
      </div>
      {report.days.length > 0 && (
        <div className="grid grid-cols-1 gap-3.5 min-[1150px]:grid-cols-[minmax(0,1fr)_380px]">
          <WeekendCompare report={report} />
          <Card className="flex flex-col pt-1.5 pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Lo que más sumó fuera de la dieta</CardTitle>
              {items.length > 0 && (
                <button type="button" onClick={onList} className={cn('flex min-h-11 shrink-0 items-center gap-1 text-sm font-[650] text-primary', FOCUS)}>
                  Ver las {items.length}
                  <ChevronRight className="size-[18px]" aria-hidden />
                </button>
              )}
            </div>
            <OffPlanList items={items.slice(0, TOP)} onPick={(date) => go('dias', date)} roomy />
          </Card>
        </div>
      )}
      <FeedbackCard report={report} />
    </>
  )
}
