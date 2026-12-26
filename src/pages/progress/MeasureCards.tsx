import { Home, Ruler, Scale } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { formatDecimal } from '@/lib/decimal'
import { cardDateLabel, type Change, type MeasureGroupView, type MetricCard, type MetricGroup } from '@/lib/measureStats'
import { measurePath } from '@/routes/paths'
import { cn } from '@/lib/utils'

const GROUP_ICON: Record<MetricGroup, typeof Scale> = { tanita: Scale, home: Home, girth: Ruler }

const UNIT_TEXT = { kg: ' kg', '%': ' %', nivel: ' nivel', cm: ' cm' } as const

// El cambio: neutro dentro del ruido y en los kg; en verde solo si es fuera del ruido y a favor del objetivo.
export function ChangeChip({ change }: { change: Change }) {
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-[11.5px] leading-[1.3] font-[650] whitespace-nowrap tabular-nums',
        change.tone === 'good' ? 'bg-primary/15 text-primary' : 'bg-secondary text-foreground dark:bg-border',
        change.tone === 'noise' && 'text-muted-foreground',
      )}
    >
      {change.text}
      {change.withinNoise && <span className="sr-only"> (dentro del margen de medida)</span>}
    </span>
  )
}

function ChangeRow({ label, change }: { label: string; change: Change | null }) {
  if (!change) return null
  return (
    <span className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-0.5">
      <span className="text-[12px] font-normal text-muted-foreground">{label}</span>
      <ChangeChip change={change} />
    </span>
  )
}

// Un lado de bíceps o cuádriceps: «D 37,1». La letra va pequeña y la cifra manda.
function SideValue({ side, value, digits }: { side: 'D' | 'I'; value: number; digits: number }) {
  return (
    <span className="whitespace-nowrap">
      <b className="text-[12px] font-semibold tracking-normal text-muted-foreground">{side}</b> {formatDecimal(value, digits)}
    </span>
  )
}

function MetricTile({ card, today, userId }: { card: MetricCard; today: string; userId: string }) {
  const { metric, last } = card
  return (
    <Link
      to={measurePath(metric.id, userId)}
      className="flex min-h-11 min-w-0 flex-col gap-1 rounded-card bg-card p-3 text-card-foreground shadow-recipiente focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring dark:ring-1 dark:ring-border"
    >
      <span className="text-label [overflow-wrap:anywhere]">{metric.id === 'peso' ? 'Último pesaje' : metric.label}</span>
      {metric.pairField ? (
        <span className="flex flex-wrap items-baseline gap-x-2 text-quantity">
          <SideValue side="D" value={last.value} digits={metric.digits} />
          {card.lastSecond && <SideValue side="I" value={card.lastSecond.value} digits={metric.digits} />}
          <small className="text-[12px] font-semibold tracking-normal text-muted-foreground">{UNIT_TEXT[metric.unit]}</small>
        </span>
      ) : (
        <span className="text-quantity whitespace-nowrap">
          {formatDecimal(last.value, metric.digits)}
          <small className="text-[12px] font-semibold tracking-normal text-muted-foreground">{UNIT_TEXT[metric.unit]}</small>
        </span>
      )}
      <span className="text-label font-normal text-muted-foreground">{cardDateLabel(card, today)}</span>
      {metric.id !== 'peso' && (card.vsPrevious || card.vsFirst) && (
        <span className="mt-1 flex flex-col gap-1 border-t border-border pt-1.5">
          <ChangeRow label="Anterior" change={card.vsPrevious} />
          {card.count > 2 && <ChangeRow label="Primera" change={card.vsFirst} />}
        </span>
      )}
    </Link>
  )
}

type MeasureCardsProps = { groups: MeasureGroupView[]; today: string; userId: string; emptyGirth: ReactNode }

// «Medidas» de la pestaña «Peso»: una cuadrícula de tarjetas por fuente; cada una abre su detalle.
export function MeasureCards({ groups, today, userId, emptyGirth }: MeasureCardsProps) {
  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => {
        const Icon = GROUP_ICON[group.group]
        return (
          <section key={group.group} aria-labelledby={`grupo-${group.group}`} className="flex flex-col gap-2">
            <h3 id={`grupo-${group.group}`} className="flex flex-wrap items-center gap-x-2 text-section">
              <Icon className="size-[18px] text-muted-foreground" strokeWidth={1.9} aria-hidden />
              {group.title}
              <span className="text-label font-normal text-muted-foreground">{group.summary}</span>
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {group.cards.map((card) => (
                <MetricTile key={card.metric.id} card={card} today={today} userId={userId} />
              ))}
            </div>
          </section>
        )
      })}
      {!groups.some((group) => group.group === 'girth') && emptyGirth}
    </div>
  )
}
