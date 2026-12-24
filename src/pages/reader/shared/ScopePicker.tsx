import { NativeSelect } from '@/components/NativeSelect'
import type { ReaderReport } from '@/lib/readerReport'
import { scopeOptions, selectedScope } from '@/lib/readerView'

// Qué dieta se ve en detalle en Resumen, Días y Dieta. Con una sola opción no hay nada que elegir.
export function ScopePicker({ report, onScope }: { report: ReaderReport; onScope: (scope: string) => void }) {
  const options = scopeOptions(report)
  if (options.length < 2) return null
  return <NativeSelect label="Dieta que ver" hideLabel value={selectedScope(report)} onChange={onScope} options={options} />
}
