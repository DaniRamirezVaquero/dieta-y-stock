import { addDays } from '@/lib/dates'
import type { Evolution } from '@/lib/readerView'
import { cn } from '@/lib/utils'
import { dayX } from '../shared/EvolutionChart'
import { blockLabel, CHART_LEFT, kg, pct } from './evolutionFormat'
import { FOCUS } from './ui'

// Por debajo de este ancho relativo una dieta no se puede tocar en su sitio: van todas iguales, en fila.
const MIN_BLOCK = 0.07

// La banda de dietas, alineada con la gráfica.
export function DietBand({ evo, width, today, selected, onSelect }: { evo: Evolution; width: number; today: string; selected: string | null; onSelect: (id: string | null) => void }) {
  if (evo.blocks.length === 0) return null
  const spans = evo.blocks.map((block) => {
    const left = dayX(evo, width, CHART_LEFT, block.from)
    const right = dayX(evo, width, CHART_LEFT, block.to < evo.to ? addDays(block.to, 1) : evo.to)
    return { left: (left / width) * 100, size: Math.max(0, right - left) / width }
  })
  const aligned = spans.every((span) => span.size >= MIN_BLOCK)
  return (
    <div className="relative min-h-[50px]">
      <div className="absolute inset-y-0 left-0 flex w-[11%] flex-col justify-center">
        <span className="text-sm leading-tight font-[650]">Cada dieta</span>
        <span className="text-[13px] leading-tight text-muted-foreground">peso y plan</span>
      </div>
      <div className={cn(!aligned && 'flex gap-0.5 pl-[12%]')} role="group" aria-label="Dietas">
        {evo.blocks.map((block, index) => {
          const on = block.diet.id === selected
          return (
            <button
              key={block.diet.id}
              type="button"
              aria-pressed={on}
              aria-label={blockLabel(block, today)}
              title={block.diet.name}
              onClick={() => onSelect(on ? null : block.diet.id)}
              style={aligned ? { left: `${spans[index].left}%`, width: `calc(${spans[index].size * 100}% - 2px)` } : undefined}
              className={cn('h-[46px] min-w-0 overflow-hidden rounded-xl px-1 tabular-nums', FOCUS, aligned ? 'absolute top-0.5' : 'flex-1', on ? 'bg-primary text-primary-foreground' : 'bg-secondary')}
            >
              <span className="block truncate text-sm leading-tight font-bold">{kg(block.deltaKg)}</span>
              <span className={cn('block truncate text-[12.5px] leading-tight', !on && 'text-muted-foreground')}>{pct(block.pct)}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
