import { formatDecimal } from '@/lib/decimal'
import type { ReaderReport } from '@/lib/readerReport'
import { bodyChange, changeOf, longDate, type MetricChange } from '@/lib/readerView'
import { cn } from '@/lib/utils'
import { num } from './format'
import { Card, CardTitle, Muted } from './ui'

const muted = (change: MetricChange) => change.text.startsWith('≈')

// De qué salen las cifras, cuando no es «dos medidas completas desde la última visita».
function notes(report: ReaderReport): string[] {
  const change = bodyChange(report)
  return [
    ...(report.period?.since === 'diet' ? [`Aún no hay ninguna visita marcada. Cuando ${report.person.name} marque una al apuntar sus medidas, contará desde ese día.`] : []),
    ...(change?.source === 'trend' ? ['Solo el peso: sale de los pesajes de casa, porque aún no hay otra medida completa.'] : []),
    ...(change?.changes.some((item) => item.withinNoise) ? ['≈ dentro del margen de error de la medida'] : []),
  ]
}

// La barra que reparte lo perdido (o ganado) entre grasa y el resto: solo si la grasa va en la misma dirección.
function Split({ weight, fat, muscle, height }: { weight: MetricChange; fat: MetricChange | null; muscle: MetricChange | null; height: string }) {
  if (!fat || fat.delta === 0 || Math.sign(fat.delta) !== Math.sign(weight.delta) || Math.abs(fat.delta) > Math.abs(weight.delta)) return null
  const rest = Math.max(0, Math.abs(weight.delta) - Math.abs(fat.delta))
  return (
    <div>
      <div className="flex gap-0.5">
        <div style={{ flex: Math.max(0.1, Math.abs(fat.delta)) }} className={cn('flex min-w-0 items-center overflow-hidden rounded-l-lg rounded-r-sm bg-primary px-2.5 text-[13px] font-[650] whitespace-nowrap text-primary-foreground tabular-nums', height, rest === 0 && 'rounded-r-lg')}>
          {formatDecimal(Math.abs(fat.delta), 1)} de grasa
        </div>
        {rest > 0 && <div style={{ flex: rest }} className={cn('min-w-6 rounded-l-sm rounded-r-lg bg-muted-foreground', height)} />}
      </div>
      {muscle && muscle.delta !== 0 && Math.sign(muscle.delta) === Math.sign(weight.delta) && (
        <p className="pt-1 text-right text-[13px] leading-[1.3] text-muted-foreground tabular-nums">{formatDecimal(Math.abs(muscle.delta), 1)} de músculo</p>
      )}
    </div>
  )
}

function useSummary(report: ReaderReport) {
  const change = bodyChange(report)
  const weight = change ? changeOf(change.changes, 'weight') : null
  return { change, weight, others: change?.changes.filter((item) => item.metric.id !== 'weight') ?? [] }
}

const Nothing = ({ report }: { report: ReaderReport }) => (
  <>
    <p className="text-body text-muted-foreground">Aún no hay dos medidas para comparar.</p>
    {notes(report).map((note) => (
      <Muted key={note}>{note}</Muted>
    ))}
  </>
)

// Tablet horizontal: tarjeta alta a la izquierda.
export function BodyPanel({ report }: { report: ReaderReport }) {
  const { change, weight, others } = useSummary(report)
  return (
    <Card className="flex flex-col gap-3">
      <CardTitle>Qué ha cambiado en su cuerpo</CardTitle>
      {!change || !weight ? (
        <Nothing report={report} />
      ) : (
        <>
          <div className="flex items-end justify-between gap-2">
            <p className="text-[46px] leading-[0.95] font-extrabold tracking-[-0.03em] whitespace-nowrap tabular-nums">
              {weight.text}
              <span className="text-lg font-semibold tracking-normal text-muted-foreground"> kg</span>
            </p>
            <p className="text-right text-[13px] leading-[1.3] text-muted-foreground tabular-nums">
              de {num(weight.from)}
              <br />a {num(weight.to)} kg
            </p>
          </div>
          <Split weight={weight} fat={changeOf(change.changes, 'fatKg')} muscle={changeOf(change.changes, 'muscle')} height="h-[30px]" />
          <ul className="mt-auto divide-y">
            {others.map((item) => (
              <li key={item.metric.id} className="grid min-h-10 grid-cols-[62px_minmax(0,1fr)_auto] items-center gap-x-2">
                <span className="text-sm font-[650]">{item.metric.label}</span>
                <span className="truncate text-[13px] text-muted-foreground tabular-nums">
                  {num(item.from)} → {num(item.to)} {item.metric.unit === '%' ? '' : item.metric.unit}
                </span>
                <span className={cn('text-body whitespace-nowrap tabular-nums', muted(item) ? 'font-medium text-muted-foreground' : 'font-bold')}>{item.text}</span>
              </li>
            ))}
          </ul>
          {notes(report).map((note) => (
            <Muted key={note}>{note}</Muted>
          ))}
          <p className="sr-only">
            Del {longDate(change.fromDay)} al {longDate(change.toDay)}
          </p>
        </>
      )}
    </Card>
  )
}

// Tablet vertical y escritorio: una franja de columnas sobre los días.
export function BodyStrip({ report }: { report: ReaderReport }) {
  const { change, weight, others } = useSummary(report)
  if (!change || !weight) {
    return (
      <Card label="Qué ha cambiado en su cuerpo" className="flex flex-col gap-1 py-3">
        <Nothing report={report} />
      </Card>
    )
  }
  return (
    <Card label="Qué ha cambiado en su cuerpo" className="py-3">
      <div className="flex flex-wrap items-stretch gap-x-3 gap-y-2">
        <div className="flex min-w-[200px] flex-[1.75] flex-col justify-center gap-2">
          <p className="flex items-baseline gap-2.5">
            <span className="text-[34px] leading-none font-extrabold tracking-[-0.03em] whitespace-nowrap tabular-nums">
              {weight.text}
              <span className="text-base font-semibold tracking-normal text-muted-foreground"> kg</span>
            </span>
            <span className="text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">
              {num(weight.from)} → {num(weight.to)}
            </span>
          </p>
          <Split weight={weight} fat={changeOf(change.changes, 'fatKg')} muscle={null} height="h-6" />
        </div>
        {others.map((item) => (
          <div key={item.metric.id} className="flex min-w-[78px] flex-1 flex-col justify-center gap-0.5 border-l pl-3">
            <span className="text-[13px] font-[650]">{item.metric.label}</span>
            <span className={cn('text-[21px] leading-[1.1] tracking-[-0.02em] whitespace-nowrap tabular-nums', muted(item) ? 'font-medium text-muted-foreground' : 'font-[750]')}>
              {item.text}
              <span className="text-xs font-semibold tracking-normal text-muted-foreground"> {item.metric.changeUnit}</span>
            </span>
            <span className="text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">
              {num(item.from)} → {num(item.to)}
            </span>
          </div>
        ))}
      </div>
      {notes(report).map((note) => (
        <Muted key={note} className="pt-1">
          {note}
        </Muted>
      ))}
    </Card>
  )
}
