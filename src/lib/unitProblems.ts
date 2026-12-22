import { UNIT_GRAMS_MAX } from '@/lib/amountLimits'
import { parseDecimal } from '@/lib/nutrition'

const UNIT_NAME_MAX = 30

export type UnitProblem = { key: string; part: 'name' | 'grams'; message: string }

// La primera fila de unidades caseras que no se puede guardar y qué parte hay que corregir; null si todas valen.
export function unitProblem(units: ReadonlyArray<{ key: string; name: string; grams: string }>): UnitProblem | null {
  const seen = new Set<string>()
  for (const { key, ...unit } of units) {
    const name = unit.name.trim()
    if (name === '' && unit.grams.trim() === '') continue
    if (name === '') return { key, part: 'name', message: 'Pon el nombre de cada unidad.' }
    if (name.length > UNIT_NAME_MAX) return { key, part: 'name', message: `El nombre de la unidad admite hasta ${UNIT_NAME_MAX} caracteres.` }
    const parsed = parseDecimal(unit.grams)
    const grams = parsed === null ? null : Math.round(parsed * 10) / 10
    if (grams === null || grams <= 0 || grams > UNIT_GRAMS_MAX) {
      return { key, part: 'grams', message: `Revisa los gramos de «${name}»: entre 0 y ${UNIT_GRAMS_MAX}.` }
    }
    if (seen.has(name.toLowerCase())) return { key, part: 'name', message: 'Hay dos unidades con el mismo nombre.' }
    seen.add(name.toLowerCase())
  }
  return null
}
