import type { StorageLocation } from '@/lib/catalogLabels'
import { countingPack, isLooseFood, type Pack } from '@/lib/foodPack'
import type { Food } from '@/lib/foods'
import { formatDecimal } from '@/lib/decimal'
import type { StockItem } from '@/lib/stock'
import { PACK_TOLERANCE_G } from '@/lib/thawAmount'
import { pluralizeUnit } from '@/lib/text'

// Cómo se presentan los envases de Stock (#362): los iguales van juntos en una fila, sin cambiar nada de lo guardado.

// Una fila de la ficha: uno o varios envases que se leen igual. `count` son sus paquetes (null = un lote cuya cantidad
// no son paquetes exactos) y `per` los gramos de cada uno.
export type StockRowGroup = { key: string; items: StockItem[]; location: StorageLocation; count: number | null; per: number }

// Paquetes exactos que hay en un envase; null si no se sabe el paquete o no cuadra.
export function exactPacks(item: StockItem, food: Food | undefined): number | null {
  const pack = countingPack(food)
  if (!pack || pack.grams <= 0) return null
  const count = Math.round(item.quantity / pack.grams)
  return count >= 1 && Math.abs(item.quantity - count * pack.grams) <= PACK_TOLERANCE_G ? count : null
}

// Un envase cerrado sin nada que lo distinga: se junta con los de su mismo sitio y peso.
const isPlain = (item: StockItem) =>
  item.dishId === null && item.openedOn === null && !item.thawedOn && !item.refrozen && !item.pack

function single(item: StockItem, food: Food | undefined): StockRowGroup {
  const exact = item.openedOn === null && !item.pack ? exactPacks(item, food) : null
  const pack = countingPack(food)
  // Un lote que no cuadra: no se sabe cuántos son.
  const count = exact ?? (item.openedOn === null && pack && item.quantity > pack.grams + PACK_TOLERANCE_G ? null : 1)
  return { key: item.id, items: [item], location: item.location, count, per: exact ? item.quantity / exact : item.quantity }
}

// Las filas de una ficha, en el orden de los envases (la primera de cada grupo manda su sitio en la lista).
export function stockRowGroups(items: StockItem[], food: Food | undefined): StockRowGroup[] {
  const groups: StockRowGroup[] = []
  for (const item of items) {
    const row = single(item, food)
    const match =
      isPlain(item) && row.count !== null && !isLooseFood(food)
        ? groups.find(
            (group) =>
              group.location === item.location &&
              group.count !== null &&
              group.items.every(isPlain) &&
              Math.abs(group.per - row.per) <= PACK_TOLERANCE_G,
          )
        : undefined
    if (!match) groups.push(row)
    else {
      match.items.push(item)
      match.count = (match.count as number) + (row.count as number)
    }
  }
  return groups
}

export const rowQuantity = (row: Pick<StockRowGroup, 'items'>) => row.items.reduce((sum, item) => sum + item.quantity, 0)

// Las unidades terminadas en -a, -dad o -ión son femeninas («latas cerradas», «unidades tiradas»).
export const isFeminine = (unit: string) => /(a|ad|ión)$/i.test(unit.trim())

export const packName = (food: Food | undefined) => countingPack(food)?.name ?? 'envase'

// «3 paquetes», «1 brick».
export const packsText = (count: number, food: Food | undefined) => pluralizeUnit(count, packName(food))

// Cómo se llama la fila.
export function rowName(row: StockRowGroup, food: Food | undefined): string {
  const [item] = row.items
  if (item.dishId !== null) return 'Raciones'
  if (item.pack) return `Paquete ${item.pack.no}`
  if (item.openedOn !== null) return 'Envase abierto'
  if (item.refrozen && item.location === 'freezer') return 'Recongelado'
  if (isLooseFood(food)) return 'Suelto'
  if (row.count === null) return 'Cerrados'
  if (row.count === 1) return 'Cerrado'
  return `${packsText(row.count, food)} ${isFeminine(packName(food)) ? 'cerradas' : 'cerrados'}`
}

export type Allocation = { item: StockItem; quantity: number; all: boolean }

// Reparte `grams` entre los envases de una fila: primero enteros y el resto del siguiente. Si a uno le quedaría
// menos de medio gramo, sale entero.
export function takeFrom(items: StockItem[], grams: number): Allocation[] {
  const taken: Allocation[] = []
  let left = grams
  for (const item of items) {
    if (left <= PACK_TOLERANCE_G / 100) break
    const all = left >= item.quantity - 0.5
    const quantity = all ? item.quantity : Math.round(left * 100) / 100
    taken.push({ item, quantity, all })
    left -= quantity
  }
  return taken
}

// Lo que sale se puede deshacer si solo se van envases enteros (o paquetes enteros de un lote).
export function onlyWholeEnvelopes(allocations: Allocation[], per: number): boolean {
  return allocations.every(({ quantity, all }) => {
    if (all) return true
    const packs = Math.round(quantity / per)
    return packs >= 1 && Math.abs(quantity - packs * per) <= PACK_TOLERANCE_G
  })
}

// Gramos de `count` paquetes de la fila (todos = todo lo que hay, sin restos por redondeo).
export function packsGrams(row: StockRowGroup, count: number): number {
  return count >= (row.count ?? 1) ? rowQuantity(row) : Math.min(rowQuantity(row), count * row.per)
}

// El paquete con el que se parte una fila de varios al moverla.
export const rowPack = (row: StockRowGroup, food: Food | undefined): Pack | undefined =>
  (row.count ?? 1) > 1 ? { grams: row.per, name: packName(food) } : undefined

export const gramsLabel = (grams: number) => `${formatDecimal(grams, grams < 10 ? 1 : 0)} g`
