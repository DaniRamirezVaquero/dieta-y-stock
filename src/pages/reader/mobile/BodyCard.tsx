import { changeOf, type BodyChange, type MetricChange } from '@/lib/readerView'
import { one } from './format'
import { Card } from './ui'

const range = (change: MetricChange) => `${one(change.from)} → ${one(change.to)}`

// La barra solo reparte la grasa y el músculo si los dos se movieron hacia el mismo lado que el peso.
function split(change: BodyChange) {
  const weight = changeOf(change.changes, 'weight')
  const fat = changeOf(change.changes, 'fatKg')
  const muscle = changeOf(change.changes, 'muscle')
  if (!weight || !fat || !muscle) return null
  const same = (item: MetricChange) => item.delta !== 0 && Math.sign(item.delta) === Math.sign(weight.delta)
  return same(fat) && same(muscle) ? { fat, muscle } : null
}

export function BodyCard({ change }: { change: BodyChange }) {
  const weight = changeOf(change.changes, 'weight')
  if (!weight) return null
  const bar = split(change)
  const cells = change.changes.filter((item) => item.metric.id !== 'weight' && !(bar && (item.metric.id === 'fatKg' || item.metric.id === 'muscle')))
  return (
    <Card aria-label="Cambio de su cuerpo" className="flex flex-col gap-1.5">
      <div className="flex items-end justify-between gap-3">
        <p className="text-[40px] leading-[0.95] font-extrabold tracking-[-0.03em] whitespace-nowrap tabular-nums">
          {weight.text}
          <span className="text-[17px] font-semibold tracking-normal text-muted-foreground"> kg</span>
        </p>
        <p className="text-right text-[13px] leading-[1.3] text-muted-foreground tabular-nums">
          Peso
          <br />
          de {one(weight.from)} a {one(weight.to)} kg
        </p>
      </div>
      {bar && (
        <div>
          <div aria-hidden className="flex gap-0.5">
            <div style={{ flexGrow: Math.abs(bar.fat.delta) }} className="flex h-[26px] basis-0 items-center overflow-hidden rounded-l-lg rounded-r bg-primary px-2.5 text-[13px] font-[650] whitespace-nowrap text-primary-foreground tabular-nums">
              {one(Math.abs(bar.fat.delta))} de grasa
            </div>
            <div style={{ flexGrow: Math.abs(bar.muscle.delta) }} className="h-[26px] min-w-[26px] basis-0 rounded-l rounded-r-lg bg-muted-foreground" />
          </div>
          <div className="flex flex-wrap justify-between gap-x-2 pt-1 text-[13px] leading-[1.3] text-muted-foreground tabular-nums">
            <span>Grasa {range(bar.fat)} kg</span>
            <span>
              {one(Math.abs(bar.muscle.delta))} de músculo, {range(bar.muscle)}
            </span>
          </div>
        </div>
      )}
      {cells.length > 0 && (
        <dl className="grid grid-cols-3 gap-2 border-t border-border pt-[7px]">
          {cells.map((item) => (
            <div key={item.metric.id} className="min-w-0">
              <dt className="text-[13px] leading-[1.3] font-[650]">{item.metric.label}</dt>
              <dd className="text-base leading-[1.3] font-semibold whitespace-nowrap text-muted-foreground tabular-nums">
                {item.text}
                <span className="text-xs"> {item.metric.changeUnit}</span>
              </dd>
              <dd className="text-xs leading-tight text-muted-foreground tabular-nums">{range(item)}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="text-xs leading-tight text-muted-foreground tabular-nums">{change.basis}</p>
      {change.source === 'trend' && <p className="text-xs leading-tight text-muted-foreground">Solo el peso: sale de la tendencia de los pesajes de casa.</p>}
      {change.changes.some((item) => item.withinNoise) && <p className="text-xs leading-tight text-muted-foreground">≈ dentro del margen de error de la medida</p>}
    </Card>
  )
}
