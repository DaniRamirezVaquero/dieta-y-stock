import { useState } from 'react'
import type { ReaderReport } from '@/lib/readerReport'
import { evolution, evolutionHeadline, paceText, type BodyMetricId } from '@/lib/readerView'
import { cn } from '@/lib/utils'
import { EvolutionChart } from '../shared/EvolutionChart'
import type { ReaderLayout } from '../useReaderLayout'
import { CumulativeChange } from './CumulativeChange'
import { DietBand } from './DietBand'
import { DietPanel } from './DietPanel'
import { CHART_LEFT } from './evolutionFormat'
import { Header } from './Header'
import { Card, CardTitle, Empty } from './ui'
import { VisitsTable } from './VisitsTable'

const SIZES = { portrait: [730, 232], landscape: [680, 270], desktop: [780, 330] } as const

export function EvolutionScreen({ report, layout }: { report: ReaderReport; layout: Exclude<ReaderLayout, 'mobile'> }) {
  const evo = evolution(report)
  const [wanted, setMetric] = useState<BodyMetricId>('weight')
  const [dietId, setDiet] = useState<string | null>(null)
  if (!evo) {
    return (
      <>
        <Header report={report} lines={['Evolución']} />
        <Empty title="Aún no hay medidas" text={`En cuanto ${report.person.name} apunte la primera, verás aquí su peso, su grasa, su músculo y sus contornos.`} />
      </>
    )
  }
  const metric = evo.metrics.find((item) => item.id === wanted) ?? evo.metrics[0]
  const block = evo.blocks.find((item) => item.diet.id === dietId) ?? null
  const [width, height] = SIZES[layout]
  const portrait = layout === 'portrait'
  return (
    <>
      <Header report={report} lines={[evolutionHeadline(evo)]} sub={`${paceText(report)} Toca una medida o una dieta`} compact={portrait} />
      <div className={cn('grid items-start gap-3.5', portrait ? 'grid-cols-1' : 'grid-cols-[minmax(0,1fr)_304px]')}>
        <Card className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <CardTitle>
              {metric.label} <span className="font-medium text-muted-foreground">({metric.unit})</span>
            </CardTitle>
            <ul className="flex gap-3.5 text-[13px] text-muted-foreground" aria-label="Leyenda">
              {metric.id === 'weight' && (
                <>
                  <li className="flex items-center gap-1.5">
                    <span aria-hidden className="size-[7px] rounded-full bg-muted-foreground/60" />
                    Pesaje
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span aria-hidden className="h-[2.5px] w-[18px] rounded-full bg-primary" />
                    Tendencia
                  </li>
                </>
              )}
              <li className="flex items-center gap-1.5">
                <span aria-hidden className="size-[11px] rounded-full border-[1.7px] border-foreground" />
                {evo.columnKind === 'visits' ? 'Visita' : 'Medida'}
              </li>
            </ul>
          </div>
          <EvolutionChart evo={evo} metric={metric} width={width} height={height} left={CHART_LEFT} span={block} />
          <DietBand evo={evo} width={width} today={report.today} selected={dietId} onSelect={setDiet} />
          {evo.columns.length > 0 && <VisitsTable evo={evo} metric={metric.id} onMetric={setMetric} span={block} today={report.today} />}
        </Card>
        <Card className={cn(portrait ? 'grid grid-cols-[minmax(0,1fr)_330px] gap-7' : 'flex flex-col gap-3')}>
          <DietPanel report={report} evo={evo} block={block} onClear={() => setDiet(null)} />
          <div className={cn(!portrait && 'border-t pt-3 empty:hidden')}>
            <CumulativeChange evo={evo} />
          </div>
        </Card>
      </div>
    </>
  )
}
