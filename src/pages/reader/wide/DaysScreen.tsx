import { Segmented } from '@/components/Segmented'
import { detailLimitText, followedText, daysSummary, longDate, mealsHeadline, offPlanItems } from '@/lib/readerView'
import { DayDetail } from './DayDetail'
import { DayMatrix, type MatrixConfig } from './DayMatrix'
import { dayTitle, offPlanLabel, selectedDay } from './format'
import { Header } from './Header'
import { OffPlanList } from './OffPlan'
import type { DetailMode, ScreenProps } from './types'
import { Card, CardTitle, Empty, Legend } from './ui'

const MATRIX: MatrixConfig = { meals: 'rows', kcal: { height: 102, base: 68, k: 0.12 }, protein: true, mealRow: 36, extraRow: 34, weight: 0, summary: true, labelWidth: 108 }

type Props = ScreenProps & { day: string | null; onDay: (day: string | null) => void; mode: DetailMode; onMode: (mode: DetailMode) => void }

// Tablet horizontal: la matriz de días y comidas y, debajo, el día elegido o todo lo que se salió del plan.
export function DaysScreen({ report, scope, day, onDay, mode, onMode }: Props) {
  const summary = daysSummary(report)
  const chosen = selectedDay(report.days, day)
  const items = offPlanItems(report.days)
  const lines = [summary.all.meals > 0 ? followedText(summary.all) : null, mealsHeadline(summary)]
  const range = report.days.length > 0 ? `Del ${longDate(report.days[0].date)} al ${longDate(report.days[report.days.length - 1].date)}` : null
  const pick = (date: string) => {
    onMode('day')
    onDay(date)
  }
  return (
    <>
      <Header report={report} lines={lines.some(Boolean) ? lines : ['Días']} sub={detailLimitText(report) ?? range} scope={scope} />
      {!chosen ? (
        <Empty title="Aún no hay días que mostrar" text={`Cuando ${report.person.name} importe su dieta y registre comidas, verás aquí qué comió cada día y qué se salió del plan.`} />
      ) : (
        <>
          <Card className="flex flex-col gap-2 pt-2.5 pb-3">
            <DayMatrix report={report} config={MATRIX} selected={chosen.date} onPick={pick} />
            <Legend withPlan />
          </Card>
          <Card className="flex flex-col gap-2.5 pt-2.5 pb-3.5">
            <div className="flex min-h-11 items-center justify-between gap-3">
              <CardTitle>{mode === 'day' ? dayTitle(chosen.date) : 'Cambiadas, fuera, libres y extras'}</CardTitle>
              <div className="w-[330px] shrink-0">
                <Segmented
                  label="Qué ver"
                  value={mode}
                  onChange={onMode}
                  options={[
                    { value: 'day', label: 'Este día' },
                    { value: 'list', label: offPlanLabel(items.length) },
                  ]}
                />
              </div>
            </div>
            {mode === 'day' ? <DayDetail day={chosen} variant="columns" /> : <OffPlanList items={items} onPick={pick} className="grid-cols-3 min-[1150px]:grid-cols-4" />}
          </Card>
        </>
      )}
    </>
  )
}
