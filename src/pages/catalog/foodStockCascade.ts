import { formatNumber } from '@/lib/nutrition'
import { fetchStock } from '@/lib/stock'
import type { Cascade } from './ConfirmDelete'

// Borrar un alimento borra también sus envases y su historial (FK en cascada): hay que decirlo antes.
export async function foodStockCascade(householdId: string, foodId: string): Promise<Cascade | null> {
  const { data, error } = await fetchStock(householdId)
  if (error) {
    return {
      warning: 'No hemos podido mirar el stock: si tiene envases, también se borran.',
      confirmLabel: 'Borrar alimento y stock',
    }
  }
  const items = data.filter((item) => item.foodId === foodId && item.quantity > 0)
  if (items.length === 0) return null
  const grams = formatNumber(items.reduce((total, item) => total + item.quantity, 0))
  const packs = items.length === 1 ? '1 envase' : `${items.length} envases`
  return {
    warning: `También se borran ${packs} (${grams} g) del stock y su historial.`,
    confirmLabel: 'Borrar alimento y stock',
  }
}
