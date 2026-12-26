import { Segmented } from '@/components/Segmented'
import { bodyChange, bodyHeadline, daysSummary, detailLimitText, followedText, offPlanItems, planHeadline, rangeText, sinceText } from '@/lib/readerView'
import { FeedbackCard } from '../shared/FeedbackCard'
import { BodyStrip } from './BodySummary'
import { WeekendCompare } from './WeekendCompare'
import { DayDetail } from './DayDetail'
import { DayMatrix, type MatrixConfig } from './DayMatrix'
import { DayRows } from './DayRows'
import { dayTitle, difference, offPlanLabel, selectedDay, whole } from './format'
import { Header } from './Header'
import { OffPlanList } from './OffPlan'
import type { DetailMode, ScreenProps } from './types'
import { Card, CardTitle, Empty, Legend, Muted } from './ui'

const DESKTOP: MatrixConfig = { meals: 'rows', kcal: { height: 108, base: 72, k: 0.12 }, protein: true, mealRow: 34, extraRow: 32, weight: 128, summary: true, labelWidth: 94 }

type Props = ScreenProps & { layout: 'portrait' | 'desktop'; day: string | null; onDay: (day: string | null) => void; mode: DetailMode; onMode: (mode: DetailMode) => void }

// Tablet vertical y escritorio: «Resumen» y «Días» en una sola pantalla.
export function CombinedScreen({ report, scope, layout, day, onDay, mode, onMode }: Props) {
  const portrait = layout === 'portrait'
  const summary = daysSummary(report)
  const chosen = selectedDay(report.days, day)
  const items = offPlanItems(report.days)
  const lines = [bodyHeadline(bodyChange(report)), planHeadline(summary)]
  const { period } = report
  const followed = summary.all.meals > 0 ? `${summary.all.onPlan} de ${summary.all.meals} comidas según el plan` : null
  const sub =
    period &&
    [`${sinceText(period)}: ${rangeText(period)}${followed ? `. ${followed}` : ''}`, detailLimitText(report)].filter(Boolean).join('. ')
  const pick = (date: string) => {
    onMode('day')
    onDay(date)
  }
  const nothing = report.days.length === 0 && report.measurements.length === 0
  const header = <Header report={report} lines={lines.some(Boolean) ? lines : [summary.all.meals > 0 ? followedText(summary.all) : `Resumen de ${report.person.name}`]} sub={sub} scope={scope} compact={portrait} />

  if (nothing) {
    return (
      <>
        {header}
        <Empty title="Aún no hay medidas ni dieta" text={`En cuanto ${report.person.name} apunte su peso, verás aquí cómo evoluciona y qué ha pasado desde la última visita.`} />
        <FeedbackCard report={report} />
      </>
    )
  }
  const noDays = <Empty title="Aún no hay días que mostrar" text={`Cuando ${report.person.name} importe su dieta y registre comidas, verás aquí qué comió cada día y qué se salió del plan.`} />

  if (portrait) {
    return (
      <>
        {header}
        <BodyStrip report={report} />
        {!chosen ? (
          noDays
        ) : (
          <>
            <Card label="Día a día" className="flex flex-col gap-2 pt-2.5 pb-3">
              <div className="overflow-x-auto">
                <div className="min-w-[600px]">
                  <DayRows report={report} selected={chosen.date} onPick={pick} />
                </div>
              </div>
              <Legend withPlan />
            </Card>
            <Card className="flex flex-col gap-1.5 py-2.5">
              <div className="flex flex-wrap items-baseline gap-x-2.5">
                <CardTitle>{dayTitle(chosen.date)}</CardTitle>
                <Muted>{[chosen.eaten && `${whole(chosen.eaten.kcal)} kcal`, difference(chosen)].filter(Boolean).join(', ')}</Muted>
              </div>
              <DayDetail day={chosen} variant="meals" />
            </Card>
            <Card className="flex flex-col gap-1.5 py-2.5">
              <CardTitle>{offPlanLabel(items.length)}</CardTitle>
              <OffPlanList items={items} onPick={pick} className="grid-cols-2" roomy />
            </Card>
            <WeekendCompare report={report} />
          </>
        )}
        <FeedbackCard report={report} />
      </>
    )
  }

  return (
    <>
      {header}
      <div className="grid grid-cols-[minmax(0,1fr)_316px] items-start gap-3.5">
        <div className="flex min-w-0 flex-col gap-3.5">
          <BodyStrip report={report} />
          {!chosen ? (
            noDays
          ) : (
            <Card className="flex flex-col gap-2 pt-3.5 pb-3">
              <div className="flex items-baseline justify-between gap-3">
                <CardTitle>Comidas, kcal y peso, día a día</CardTitle>
                <Muted>Elige un día para ver qué comió</Muted>
              </div>
              <DayMatrix report={report} config={DESKTOP} selected={chosen.date} onPick={pick} />
              <Legend withPlan />
            </Card>
          )}
          <FeedbackCard report={report} />
        </div>
        {chosen && (
          <Card label="Detalle" className="flex flex-col gap-2.5 pt-3">
            <Segmented
              label="Qué ver"
              value={mode}
              onChange={onMode}
              options={[
                { value: 'day', label: 'Este día' },
                { value: 'list', label: offPlanLabel(items.length) },
              ]}
            />
            {mode === 'day' ? (
              <>
                <CardTitle>{dayTitle(chosen.date)}</CardTitle>
                <DayDetail day={chosen} variant="stack" />
              </>
            ) : (
              <>
                <CardTitle>Cambiadas, fuera, libres y extras</CardTitle>
                <OffPlanList items={items} onPick={pick} />
              </>
            )}
          </Card>
        )}
      </div>
    </>
  )
}
