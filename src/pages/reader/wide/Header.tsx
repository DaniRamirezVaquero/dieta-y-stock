import type { ReactNode } from 'react'
import type { ReaderReport } from '@/lib/readerReport'
import { personFacts } from '@/lib/readerView'
import { cn } from '@/lib/utils'

// Cabecera de cada apartado: el titular (una frase por línea), su contexto y, a la derecha, de quién son los datos.
export function Header({ report, lines, sub, scope, compact = false }: { report: ReaderReport; lines: Array<string | null>; sub?: string | null; scope?: ReactNode; compact?: boolean }) {
  const facts = personFacts(report)
  return (
    <header className="flex items-start justify-between gap-6">
      <div className="min-w-0 max-w-[820px] flex-1">
        <h1 className={cn('leading-[1.15] font-[750] tracking-[-0.02em] text-balance tabular-nums', compact ? 'text-[23px]' : 'text-[26px]')}>
          {lines.filter(Boolean).map((line) => (
            <span key={line} className="block">
              {line}
            </span>
          ))}
        </h1>
        {sub && <p className="mt-1.5 text-body leading-[1.35] text-muted-foreground tabular-nums">{sub}</p>}
        {/* En vertical no cabe al lado sin partir el titular en cuatro líneas. */}
        {scope && compact && <div className="mt-2.5 max-w-[340px]">{scope}</div>}
      </div>
      {scope && !compact && <div className="ml-auto w-[250px] shrink-0">{scope}</div>}
      <div className="max-w-[240px] shrink-0 text-right">
        <p className="flex items-center justify-end gap-2 text-section">
          <span aria-hidden className={cn('size-2.5 shrink-0 rounded-full', report.person.color === 'p2' ? 'bg-person-2' : 'bg-person-1')} />
          <span className="truncate">{report.person.name}</span>
        </p>
        {facts.body && <p className="mt-0.5 text-[13px] leading-[1.3] text-muted-foreground tabular-nums">{facts.body}</p>}
        {facts.goal && <p className="text-[13px] leading-[1.3] text-muted-foreground tabular-nums">{facts.goal}</p>}
      </div>
    </header>
  )
}
