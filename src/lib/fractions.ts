import { formatNumber, parseDecimal } from '@/lib/nutrition'

export const QUARTER = 0.25
const TOLERANCE = 0.01

export function roundToQuarter(n: number): number {
  return Math.round(n / QUARTER) * QUARTER
}

export function isQuarter(n: number): boolean {
  return Math.abs(n - roundToQuarter(n)) <= TOLERANCE
}

export function formatQuarter(n: number): string | null {
  if (!isQuarter(n)) return null

  const rounded = roundToQuarter(n)
  const whole = Math.floor(rounded)
  const remainder = Math.round((rounded - whole) / QUARTER)
  const glyphs = ['', '¼', '½', '¾']

  if (remainder === 0) return formatNumber(rounded)
  return `${whole > 0 ? formatNumber(whole) : ''}${glyphs[remainder]}`
}

export function parseAmount(text: string): number | null {
  const value = text.trim()
  if (!value || value.startsWith('-')) return null

  const glyphFractions: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75 }
  const glyphMatch = value.match(/^(\d+)?\s*([¼½¾])$/)
  if (glyphMatch) {
    return Number(glyphMatch[1] ?? 0) + glyphFractions[glyphMatch[2]]
  }

  const fractionMatch = value.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/)
  if (fractionMatch) {
    const whole = Number(fractionMatch[1] ?? 0)
    const numerator = Number(fractionMatch[2])
    const denominator = Number(fractionMatch[3])
    if (denominator === 0 || numerator >= denominator) return null
    return whole + numerator / denominator
  }

  const decimal = parseDecimal(value)
  return decimal !== null && decimal >= 0 ? decimal : null
}

export function stepQuarter(n: number, dir: 1 | -1, min = QUARTER): number {
  const scaled = n / QUARTER
  const next = dir === 1
    ? (Math.floor(scaled + Number.EPSILON * Math.max(1, Math.abs(scaled))) + 1) * QUARTER
    : (Math.ceil(scaled - Number.EPSILON * Math.max(1, Math.abs(scaled))) - 1) * QUARTER
  return Math.max(min, next)
}
