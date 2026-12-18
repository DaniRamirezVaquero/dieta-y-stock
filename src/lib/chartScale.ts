import { daysBetween } from '@/lib/dates'

// Escalas de las gráficas de «Progreso» (fase 43): sin librería, un SVG con viewBox fijo que se encoge con el ancho.
export const CHART = { width: 330, height: 184, left: 38, right: 14, top: 12, bottom: 30 } as const

export type ChartScale = {
  x: (day: string) => number
  y: (value: number) => number
  ticks: number[]
  min: number
  max: number
}

// Marcas «redondas» (1, 2, 5 × 10ⁿ) para abarcar [min, max] con unas 3 líneas.
export function niceTicks(min: number, max: number, target = 3): { ticks: number[]; min: number; max: number } {
  const span = Math.max(max - min, 0.5)
  const rough = span / target
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = ([1, 2, 5, 10].map((mult) => mult * power).find((candidate) => candidate >= rough) ?? 10 * power)
  const first = Math.floor(min / step) * step
  const ceil = Math.ceil(max / step) * step
  const last = ceil > first ? ceil : first + step
  const ticks: number[] = []
  for (let value = first; value <= last + step / 2; value += step) ticks.push(Math.round(value * 1e6) / 1e6)
  return { ticks, min: first, max: last }
}

export function makeScale(start: string, end: string, values: readonly number[]): ChartScale {
  const lo = values.length ? Math.min(...values) : 0
  const hi = values.length ? Math.max(...values) : 1
  const { ticks, min, max } = niceTicks(lo, hi)
  const days = Math.max(daysBetween(start, end), 1)
  const plotW = CHART.width - CHART.left - CHART.right
  const plotH = CHART.height - CHART.top - CHART.bottom
  return {
    x: (day) => CHART.left + (daysBetween(start, day) / days) * plotW,
    y: (value) => CHART.top + (1 - (value - min) / (max - min || 1)) * plotH,
    ticks,
    min,
    max,
  }
}
