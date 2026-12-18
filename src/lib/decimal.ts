// Acepta «80,5», «80.5» y espacios. Devuelve null si no es un número finito.
export function parseDecimal(value: string): number | null {
  const normalized = value.trim().replace(',', '.')
  if (normalized === '') return null
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

// Formato es-ES con hasta `digits` decimales: 82.4 → «82,4»; 1928 → «1.928».
export function formatDecimal(value: number, digits = 1): string {
  return new Intl.NumberFormat('es-ES', {
    maximumFractionDigits: digits,
    useGrouping: 'always',
  }).format(value)
}

const MINUS = '−'

// Cambio con signo y cifras fijas: +0,1 / −2,3 / 0,0 (sin signo si redondea a cero). Con `digits` 0, «−1».
export function formatSigned(value: number, digits = 1): string {
  const factor = 10 ** digits
  const rounded = Math.round(Math.abs(value) * factor) / factor
  const text = new Intl.NumberFormat('es-ES', { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: 'always' }).format(rounded)
  if (rounded === 0) return text
  return `${value < 0 ? MINUS : '+'}${text}`
}
