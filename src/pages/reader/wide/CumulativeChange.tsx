import { longDate, metricValue, type Evolution } from '@/lib/readerView'
import { kg } from './evolutionFormat'
import { Muted } from './ui'

// Cambio acumulado de grasa y músculo desde la primera columna.
export function CumulativeChange({ evo }: { evo: Evolution }) {
  const series = (['fatKg', 'muscle'] as const).map((id) => {
    const values = evo.columns.flatMap((column) => {
      const value = metricValue(column, id)
      return value === null ? [] : [value]
    })
    return { id, label: id === 'fatKg' ? 'Grasa' : 'Músculo', deltas: values.map((value) => value - values[0]) }
  })
  if (series.some((item) => item.deltas.length < 2)) return null
  const all = series.flatMap((item) => item.deltas)
  const low = Math.min(0, ...all)
  const range = Math.max(0.5, Math.max(0, ...all) - low)
  const y = (value: number) => 12 + (1 - (value - low) / range) * 150
  const since = longDate(evo.columns[0].day)
  const end = (item: (typeof series)[number]) => item.deltas[item.deltas.length - 1]
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <h3 className="text-sm leading-[1.3] font-[650]">Grasa y músculo</h3>
      <Muted>Cambio acumulado desde el {since}</Muted>
      <svg viewBox="0 0 272 176" className="block w-full max-w-[330px]" role="img" aria-label={`Cambio acumulado desde el ${since}: ${series.map((item) => `${item.label.toLowerCase()} ${kg(end(item))}`).join(', ')}`}>
        <line x1={0} x2={206} y1={y(0)} y2={y(0)} className="stroke-field-border" />
        {series.map((item) => (
          <g key={item.id}>
            <polyline
              points={item.deltas.map((value, index) => `${(6 + (index / (item.deltas.length - 1)) * 196).toFixed(1)},${y(value).toFixed(1)}`).join(' ')}
              fill="none"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              className={item.id === 'fatKg' ? 'stroke-primary' : 'stroke-muted-foreground'}
            />
            <circle cx={202} cy={y(end(item))} r={4.5} className={item.id === 'fatKg' ? 'fill-primary' : 'fill-muted-foreground'} />
            <text x={212} y={y(end(item))} dy="0.35em" className="fill-foreground text-[13px] font-[650]">
              {item.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}
