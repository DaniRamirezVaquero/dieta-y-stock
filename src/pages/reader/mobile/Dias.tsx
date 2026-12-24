import { useState } from 'react'
import { Segmented } from '@/components/Segmented'
import { daysSummary, detailLimitText, longDate, mealsHeadline, offPlanItems } from '@/lib/readerView'
import type { ReaderReport } from '@/lib/readerReport'
import { DaysMatrix } from './DaysMatrix'
import { OffPlanList } from './OffPlanList'
import { Empty, Note, Title } from './ui'

type Mode = 'days' | 'off'

export function Dias({ report, onDay }: { report: ReaderReport; onDay: (day: string) => void }) {
  const [mode, setMode] = useState<Mode>('days')
  const { days } = report
  if (days.length === 0) return <Empty title="Aún no hay días que mostrar" text={`Cuando ${report.person.name} registre comidas, verás aquí qué comió cada día y qué se salió del plan.`} />
  const summary = daysSummary(report)
  const items = offPlanItems(days)
  const counted = summary.all.meals > 0 ? `${summary.all.onPlan} de ${summary.all.meals} comidas según el plan.` : 'Aún no hay comidas apuntadas.'
  const limit = detailLimitText(report)
  const range = days.length === 1 ? `El ${longDate(days[0].date)}` : `Del ${longDate(days[0].date)} al ${longDate(days[days.length - 1].date)}`
  return (
    <>
      <Title sub={range}>{[counted, mealsHeadline(summary)].filter(Boolean).join(' ')}</Title>
      <Segmented
        label="Cómo ver los días"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'days', label: days.length === 1 ? 'El día' : `Los ${days.length} días` },
          { value: 'off', label: items.length > 1 ? `Las ${items.length} fuera del plan` : 'Fuera del plan' },
        ]}
      />
      {mode === 'days' ? <DaysMatrix summary={summary} days={days} onDay={onDay} /> : <OffPlanList items={items} onDay={onDay} />}
      {limit && <Note>{limit}</Note>}
    </>
  )
}
