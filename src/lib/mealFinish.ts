import type { Food } from '@/lib/foods'
import { countingPack } from '@/lib/foodPack'
import type { StockItem } from '@/lib/stock'
import { pluralizeUnit } from '@/lib/text'
import { PACK_TOLERANCE_G } from '@/lib/thawAmount'

// Envases de un alimento «Por envases»: cuántas veces se puede decir «se acabó» antes de quedarse sin él. Lo abierto
// se acaba entero; de un lote cerrado sale uno cada vez (espejo de private.confirm_meal_core).
export type PackCount = { count: number; name: string }

export function packCount(items: StockItem[], food: Food | undefined): PackCount | null {
  const pack = countingPack(food)
  if (!food || !pack || pack.grams <= 0) return null
  const count = items
    .filter((item) => item.foodId === food.id && item.quantity > 0)
    .reduce((total, item) => total + (item.openedOn !== null ? 1 : Math.max(1, Math.ceil((item.quantity - PACK_TOLERANCE_G) / pack.grams))), 0)
  return { count, name: pack.name }
}

export type FinishRow = {
  foodId: string
  name: string
  finished: boolean
  mode: 'presence' | 'by_pack'
  // Solo «Por envases»: lo que hay antes de esta comida; null si no se sabe cuánto trae el envase.
  packs: PackCount | null
}

export type FinishTexts = {
  // Antes de marcar.
  hint: string
  button: string
  // Marcado; `before` es el contador anterior, que se enseña tachado.
  state: string
  before: number | null
  // Falta un dato para llevar la cuenta.
  warning: boolean
}

// «lata», «botella»: femeninos. Vale para los nombres de envase habituales.
const isFeminine = (unit: string): boolean => unit.trim().split(' ')[0].toLocaleLowerCase('es').endsWith('a')

export function finishTexts({ mode, packs }: Pick<FinishRow, 'mode' | 'packs'>): FinishTexts {
  if (mode === 'presence') return { hint: '¿Queda algo?', button: 'No queda', state: 'No queda nada', before: null, warning: false }
  if (packs === null) {
    return { hint: 'Sin cuenta: falta su envase', button: 'Se acabó todo', state: 'Se acabó todo', before: null, warning: true }
  }
  const { count, name } = packs
  const unit = name.trim().toLocaleLowerCase('es')
  const [one, last] = isFeminine(unit) ? ['una', 'la última'] : ['un', 'el último']
  // Con el contador a 0 (solo al editar algo ya gastado) no se inventa un «quedan N».
  if (count <= 0) return { hint: '', button: `Se acabó ${one} ${unit}`, state: 'Se acabó', before: null, warning: false }
  const left = count - 1
  return {
    hint: count === 1 ? `Queda ${pluralizeUnit(1, unit)}, ${last}` : `Quedan ${pluralizeUnit(count, unit)}`,
    button: count === 1 ? `Se acabó ${last}` : `Se acabó ${one} ${unit}`,
    state: `${left === 1 ? 'Queda' : 'Quedan'} ${pluralizeUnit(left, unit)}`,
    before: count,
    warning: false,
  }
}
