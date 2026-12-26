import { lowerFirst } from '@/lib/foodExclusionsView'
import type { ReaderExclusion, ReaderReport } from '@/lib/readerReport'
import { cn } from '@/lib/utils'

const MACRO = { protein: 'misma proteína', carbs: 'mismos hidratos' } as const

function whereText({ dishCount, main, substitute }: ReaderExclusion): string | null {
  if (!dishCount) return null
  const count = `En ${dishCount} ${dishCount === 1 ? 'plato' : 'platos'}`
  return substitute && main ? `${count} · ${MACRO[main]}` : count
}

// Lo que la persona no come y qué toma en su lugar (issue 244). Solo lectura.
export function ExcludedList({ report }: { report: ReaderReport }) {
  const { name, color } = report.person
  const list = report.exclusions ?? []
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="flex items-center gap-2 text-body font-bold">
          <span aria-hidden className={cn('size-2.5 shrink-0 rounded-full', color === 'p2' ? 'bg-person-2' : 'bg-person-1')} />
          Lo que no come
        </h2>
        <span className="text-[13px] break-words text-muted-foreground">Lo ha marcado {name}</span>
      </div>
      <ul className="flex flex-col divide-y divide-border">
        {list.map((item) => {
          const where = whereText(item)
          return (
            <li key={item.food} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5">
              <span className="min-w-0 flex-1 text-sm font-[650] [overflow-wrap:anywhere]">{item.food}</span>
              <span className="min-w-0 flex-1 text-[13px] [overflow-wrap:anywhere]">
                {item.substitute ? `Come ${lowerFirst(item.substitute)}` : 'Sin nada en su lugar'}
              </span>
              {where && <span className="text-[13px] text-muted-foreground tabular-nums">{where}</span>}
            </li>
          )
        })}
      </ul>
    </>
  )
}
