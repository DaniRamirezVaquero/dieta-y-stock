import { householdUnitByAlias } from '@/lib/householdUnits'

export type QuantityQuery = { quantity: number | null; unit: string | null; query: string }

const VULGAR: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75 }
const MAX_QUANTITY = 10000

// 2, 0,5, 1.5, 1/2, ½.
function parseNumber(token: string): number | null {
  if (token in VULGAR) return VULGAR[token]
  const fraction = /^(\d+)\/(\d+)$/.exec(token)
  if (fraction) {
    const value = Number(fraction[1]) / Number(fraction[2])
    return Number.isFinite(value) ? value : null
  }
  if (!/^\d+([.,]\d+)?$/.test(token)) return null
  return Number(token.replace(',', '.'))
}

// Separa la cantidad de lo que se busca: «2 packs de agua» → { quantity: 2, unit: 'pack', query: 'agua' };
// «6 huevos» → { quantity: 6, unit: null, query: 'huevos' }; «agua» → sin cantidad. Si lo que queda sin la cantidad
// está vacío («2», «3 rollos»), no se separa nada: se busca el texto tal cual.
export function parseQuantityQuery(text: string): QuantityQuery {
  const whole = text.trim().replace(/\s+/g, ' ')
  const tokens = whole.split(' ')
  const quantity = tokens.length > 1 ? parseNumber(tokens[0]) : null
  if (quantity === null || quantity <= 0 || quantity > MAX_QUANTITY) return { quantity: null, unit: null, query: whole }

  const rest = tokens.slice(1)
  const unit = householdUnitByAlias(rest[0])
  const afterUnit = unit ? rest.slice(1) : rest
  const words = unit && ['de', 'del'].includes(afterUnit[0]?.toLocaleLowerCase('es')) ? afterUnit.slice(1) : afterUnit
  const query = words.join(' ')
  if (query === '') return { quantity: null, unit: null, query: whole }
  return { quantity, unit: unit?.key ?? null, query }
}
