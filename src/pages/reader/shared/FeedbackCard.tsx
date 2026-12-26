import { FEELINGS, levelText } from '@/lib/progressFeelings'
import type { ReaderReport } from '@/lib/readerReport'
import { longDate } from '@/lib/readerView'

// «Cómo se ha encontrado»: la última revisión contestada y, debajo de cada cifra, la anterior. Sin ninguna, no se pinta.
export function FeedbackCard({ report }: { report: ReaderReport }) {
  // Una función `reader` anterior a la fase 99 aún no manda `feedback`.
  const [latest, previous] = report.feedback ?? []
  if (!latest) return null
  return (
    <section aria-label="Cómo se ha encontrado" className="flex min-w-0 flex-col gap-2.5 rounded-card bg-card p-3.5 shadow-recipiente dark:ring-1 dark:ring-border">
      <h2 className="text-title">Cómo se ha encontrado</h2>
      <p className="text-label font-normal text-muted-foreground">Contestado el {longDate(latest.day)}</p>
      <dl className="flex gap-2">
        {FEELINGS.map(({ key, label }) => {
          const value = levelText(key, latest[key])
          const before = levelText(key, previous?.[key] ?? null)
          return (
            <div key={key} className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-inner bg-secondary p-2.5">
              <dt className="text-label font-normal text-muted-foreground">{label}</dt>
              <dd className="text-[21px] leading-tight font-bold">{value ? value.charAt(0).toUpperCase() + value.slice(1) : '—'}</dd>
              {before && <dd className="text-label font-normal text-muted-foreground">antes: {before}</dd>}
            </div>
          )
        })}
      </dl>
      {latest.note && <p className="text-body break-words whitespace-pre-line">«{latest.note}»</p>}
    </section>
  )
}
