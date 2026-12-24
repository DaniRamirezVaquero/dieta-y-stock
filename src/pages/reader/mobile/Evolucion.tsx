import { useState } from 'react'
import { evolution, evolutionHeadline, paceText, type BodyMetricId } from '@/lib/readerView'
import type { ReaderReport } from '@/lib/readerReport'
import { EvolutionChart } from '../shared/EvolutionChart'
import { DietBand } from './DietBand'
import { EvolutionTable } from './EvolutionTable'
import { Card, Empty, Title } from './ui'

const WIDTH = 336
const HEIGHT = 162
// Hueco del eje: el mismo que usa la banda de dietas.
const LEFT = 34

export function Evolucion({ report }: { report: ReaderReport }) {
  const [metricId, setMetricId] = useState<BodyMetricId>('weight')
  const [dietId, setDietId] = useState<string | null>(null)
  const evo = evolution(report)
  if (!evo) return <Empty title="Aún no hay medidas" text={`En cuanto ${report.person.name} apunte la primera, verás aquí su peso, su grasa, su músculo y sus contornos.`} />
  const metric = evo.metrics.find((item) => item.id === metricId) ?? evo.metrics[0]
  const block = evo.blocks.find((item) => item.diet.id === dietId) ?? null
  const mark = evo.columnKind === 'visits' ? 'Visita' : 'Medida'
  const isWeight = metric.id === 'weight'
  return (
    <>
      <Title sub={paceText(report)}>{evolutionHeadline(evo)}</Title>
      <Card className="px-[11px]">
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <h2 className="text-base leading-tight font-bold">
            {metric.label} <span className="font-medium text-muted-foreground">({metric.unit})</span>
          </h2>
          <div aria-hidden className="flex gap-2.5 text-xs text-muted-foreground">
            {isWeight && (
              <>
                <span className="inline-flex items-center gap-[5px]">
                  <span className="size-1.5 rounded-full bg-muted-foreground/60" />
                  Pesaje
                </span>
                <span className="inline-flex items-center gap-[5px]">
                  <span className="h-[2.5px] w-3.5 rounded-full bg-primary" />
                  Tendencia
                </span>
              </>
            )}
            <span className="inline-flex items-center gap-[5px]">
              <span className="size-2.5 rounded-full border-[1.6px] border-foreground" />
              {mark}
            </span>
          </div>
        </div>
        <EvolutionChart evo={evo} metric={metric} width={WIDTH} height={HEIGHT} left={LEFT} span={block} />
        {evo.blocks.length > 0 && <DietBand evo={evo} report={report} width={WIDTH} left={LEFT} selected={block} onSelect={setDietId} />}
      </Card>
      {evo.columns.length > 0 && <EvolutionTable evo={evo} mark={mark} metricId={metric.id} span={block} onMetric={setMetricId} />}
    </>
  )
}
