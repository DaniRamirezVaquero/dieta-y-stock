import { LOCATION_LABEL, type StorageLocation } from '@/lib/catalogLabels'
import { countingPack, isLooseFood } from '@/lib/foodPack'
import { exactPacks, isFeminine, packName } from '@/lib/stockRows'
import { groupQuantity, LOCATION_IN, type FoodStockGroup } from '@/lib/stockView'
import { pluralizeUnit } from '@/lib/text'
import { PACK_TOLERANCE_G } from '@/lib/thawAmount'

const listed = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : (parts[0] ?? ''))

// Los envases de un grupo (de un sitio) en una línea: «1 abierto · 2 cerrados», «Paquete 2», «Suelto».
export function envelopesText(group: FoodStockGroup): string {
  const { food, items } = group
  const parts: string[] = []
  const opened = items.filter((item) => item.openedOn !== null).length
  if (opened > 0) parts.push(pluralizeUnit(opened, isFeminine(packName(food)) ? 'abierta' : 'abierto'))
  const numbers = items.flatMap((item) => (item.pack && item.openedOn === null ? [item.pack.no] : [])).sort((a, b) => a - b)
  if (numbers.length > 4) parts.push(`${numbers.length} paquetes`)
  else if (numbers.length > 0) parts.push(`${numbers.length === 1 ? 'Paquete' : 'Paquetes'} ${listed(numbers.map(String))}`)
  const closed = items.filter((item) => item.openedOn === null && !item.pack)
  if (closed.length > 0) {
    if (isLooseFood(food)) parts.push('Suelto')
    else {
      const pack = countingPack(food)
      // null = un lote que no cuadra en paquetes: no se dice cuántos.
      const counts = closed.map(
        (item) => exactPacks(item, food) ?? (pack && item.quantity > pack.grams + PACK_TOLERANCE_G ? null : 1),
      )
      const word = isFeminine(packName(food)) ? 'cerrada' : 'cerrado'
      if (counts.includes(null)) parts.push(word)
      else parts.push(pluralizeUnit((counts as number[]).reduce((sum, count) => sum + count, 0), word))
    }
  }
  if (food?.stockMode === 'by_pack') parts.push('a ojo')
  return parts.join(' · ')
}

// El grupo con solo lo que hay en esos sitios.
export function groupAt(group: FoodStockGroup, location: StorageLocation): FoodStockGroup {
  const items = group.items.filter((item) => item.location === location)
  return {
    ...group,
    items,
    total: items.reduce((sum, item) => sum + item.quantity, 0),
    locations: [location],
    opened: items.filter((item) => item.openedOn !== null).length,
  }
}

const amountAt = (group: FoodStockGroup, location: StorageLocation) => groupQuantity(groupAt(group, location)).primary

// «y 900 g en el congelador y 200 g en la despensa»; null si no hay en otro sitio.
export function elsewhereText(group: FoodStockGroup, location: StorageLocation): { text: string; first: StorageLocation } | null {
  const others = group.locations.filter((where) => where !== location)
  if (others.length === 0) return null
  return { text: `y ${listed(others.map((where) => `${amountAt(group, where)} ${LOCATION_IN[where]}`))}`, first: others[0] }
}

// Buscando: «Nevera 270 g · Congelador 900 g»; con un solo sitio, «Nevera · 2 cerrados».
export function breakdownText(group: FoodStockGroup): string {
  if (group.locations.length === 1) return `${LOCATION_LABEL[group.locations[0]]} · ${envelopesText(group)}`
  return group.locations.map((where) => `${LOCATION_LABEL[where]} ${amountAt(group, where)}`).join(' · ')
}
