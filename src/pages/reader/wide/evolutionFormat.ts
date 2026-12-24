import { formatDayRecent } from '@/lib/dates'
import { formatSigned } from '@/lib/decimal'
import type { DietBlock } from '@/lib/readerView'

// Hueco a la izquierda de la gráfica, donde van las cifras del eje: la banda de dietas lo respeta.
export const CHART_LEFT = 92

export const kg = (value: number | null): string => (value === null ? '–' : `${formatSigned(value, 1)} kg`)
export const pct = (value: number | null): string => (value === null ? '–' : `${value} %`)
export const blockLabel = (block: DietBlock, today: string): string =>
  `${block.diet.name}, del ${formatDayRecent(block.from, today)} al ${formatDayRecent(block.to, today)}: peso ${kg(block.deltaKg)}, ${pct(block.pct)} según el plan`
