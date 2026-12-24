import { CalendarDays } from 'lucide-react'
import { bodyChange, bodyHeadline, daysSummary, detailLimitText, noVisitText, periodText, planHeadline } from '@/lib/readerView'
import type { ReaderReport } from '@/lib/readerReport'
import { FeedbackCard } from '../shared/FeedbackCard'
import { BodyCard } from './BodyCard'
import { DayStrip } from './DayStrip'
import { WeekendCard } from './WeekendCard'
import { Note, Title } from './ui'

export function Resumen({ report, onSeeDays }: { report: ReaderReport; onSeeDays: () => void }) {
  const change = bodyChange(report)
  const summary = daysSummary(report)
  const headline = [bodyHeadline(change), planHeadline(summary)].filter(Boolean).join(' ')
  const limit = detailLimitText(report)
  const noVisit = noVisitText(report)
  return (
    <>
      <Title sub={periodText(report)}>{headline || 'Aún no hay nada que resumir.'}</Title>
      {noVisit && (
        <div className="flex gap-2 rounded-inner bg-secondary px-3 py-[9px] text-[13px] leading-[1.35]">
          <CalendarDays className="mt-px size-[17px] flex-none text-muted-foreground" aria-hidden />
          <p>{noVisit}</p>
        </div>
      )}
      {change && <BodyCard change={change} />}
      {report.days.length > 0 && <DayStrip days={report.days} targetKcal={summary.target?.kcal ?? null} onSeeDays={onSeeDays} />}
      <WeekendCard summary={summary} />
      <FeedbackCard report={report} />
      {limit && <Note>{limit}</Note>}
    </>
  )
}
