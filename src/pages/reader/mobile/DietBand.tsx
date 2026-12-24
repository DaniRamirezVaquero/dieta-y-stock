import { formatDayRecent } from '@/lib/dates'
import { formatSigned } from '@/lib/decimal'
import { changeOf, spanChange, type BodyMetricId, type DietBlock, type Evolution } from '@/lib/readerView'
import type { ReaderReport } from '@/lib/readerReport'
import { cn } from '@/lib/utils'
import { dayX } from '../shared/EvolutionChart'
import { FOCUS } from './styles'

const BUTTON = 44
const PANEL: ReadonlyArray<{ id: BodyMetricId; label: string }> = [
  { id: 'fatKg', label: 'Grasa' },
  { id: 'muscle', label: 'Músculo' },
  { id: 'waist', label: 'Cintura' },
  { id: 'hip', label: 'Cadera' },
]

// Cada botón va bajo su dieta, sin pisarse con los de al lado.
function positions(evo: Evolution, width: number, left: number): number[] {
  const xs = evo.blocks.map((block) => (dayX(evo, width, left, block.from) + dayX(evo, width, left, block.to)) / 2 - BUTTON / 2)
  xs.forEach((x, index) => (xs[index] = Math.max(x, index === 0 ? left : xs[index - 1] + BUTTON)))
  for (let index = xs.length - 1; index >= 0; index -= 1) xs[index] = Math.min(xs[index], index === xs.length - 1 ? width - BUTTON : xs[index + 1] - BUTTON)
  return xs
}

type Props = { evo: Evolution; report: ReaderReport; width: number; left: number; selected: DietBlock | null; onSelect: (id: string | null) => void }

export function DietBand({ evo, report, width, left, selected, onSelect }: Props) {
  const xs = positions(evo, width, left)
  const range = (block: DietBlock) => `${formatDayRecent(block.from, evo.to)} – ${block.diet.to === null ? 'hoy' : formatDayRecent(block.to, evo.to)}`
  const change = selected && spanChange(report, selected.from, selected.to)
  return (
    <>
      <div className="relative h-11">
        <div aria-hidden className="flex h-11 flex-col justify-center text-xs leading-[1.3] text-muted-foreground">
          <span>Kg</span>
          <span>Plan</span>
        </div>
        {evo.blocks.map((block, index) => {
          const on = selected?.diet.id === block.diet.id
          const kg = block.deltaKg === null ? '–' : formatSigned(block.deltaKg, 1)
          const pct = block.pct === null ? '–' : `${block.pct} %`
          return (
            <button
              key={block.diet.id}
              type="button"
              aria-pressed={on}
              aria-label={`${block.diet.name}, ${range(block)}: ${block.deltaKg === null ? 'sin cambio de peso medido' : `${kg} kg`}, ${block.pct === null ? 'sin comidas apuntadas' : `${pct} según el plan`}`}
              onClick={() => onSelect(on ? null : block.diet.id)}
              className={cn('absolute top-0 flex size-11 items-center justify-center', FOCUS)}
              style={{ left: `${(xs[index] / width) * 100}%` }}
            >
              <span className={cn('flex h-[42px] w-[41px] flex-col items-center justify-center rounded-[10px] tabular-nums', on ? 'bg-primary text-primary-foreground' : 'bg-secondary')}>
                <span className="text-[13px] leading-tight font-bold">{kg}</span>
                <span className={cn('text-xs leading-tight', !on && 'text-muted-foreground')}>{pct}</span>
              </span>
            </button>
          )
        })}
      </div>
      <div aria-live="polite" className="mt-1.5 flex min-h-[68px] flex-col justify-center rounded-inner bg-secondary px-2 py-[7px]">
        {selected ? (
          <>
            <div className="flex justify-between gap-2 px-0.5 text-[13px] leading-[1.3] font-[650]">
              <span className="truncate">{selected.diet.name}</span>
              <span className="flex-none text-xs font-normal text-muted-foreground tabular-nums">{range(selected)}</span>
            </div>
            {change ? (
              <dl className="grid grid-cols-4 pt-px text-center">
                {PANEL.map(({ id, label }) => {
                  const item = changeOf(change.changes, id)
                  return (
                    <div key={id}>
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd className="text-[14.5px] leading-tight font-bold whitespace-nowrap tabular-nums">{item ? `${item.text} ${item.metric.changeUnit}` : '–'}</dd>
                    </div>
                  )
                })}
              </dl>
            ) : (
              <p className="px-0.5 text-[13px] text-muted-foreground">No hay dos medidas que comparar en esta dieta.</p>
            )}
          </>
        ) : (
          <p className="px-1 text-[13px] leading-[1.3] text-muted-foreground">Cada bloque es una dieta: kg que cambió y % de comidas según el plan. Toca uno para ver el detalle, o una medida de la tabla para dibujarla.</p>
        )}
      </div>
    </>
  )
}
