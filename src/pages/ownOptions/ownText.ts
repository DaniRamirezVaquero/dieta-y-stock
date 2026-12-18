import { formatQuarter } from '@/lib/fractions'
import type { OwnOption, OwnOptionItem } from '@/lib/ownOption'

// «Tortilla francesa», «Pan 40 g», «Pan 2 rebanadas»: sin cantidad, solo el nombre.
function itemText(item: OwnOptionItem): string {
  if (item.amount === null) return item.name
  const amount = formatQuarter(item.amount) ?? String(item.amount)
  return `${item.name} ${amount} ${item.unitName ?? 'g'}`
}

// Lo que lleva una opción, en una línea.
export const compositionText = (option: OwnOption): string => option.items.map(itemText).join(', ')
