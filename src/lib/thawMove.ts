import { moveStock, moveStockPart } from '@/lib/stock'
import { pickFreezerItems, thawAmount } from '@/lib/thawAmount'
import type { ThawReminder } from '@/lib/thawReminders'

const freezerTotal = (reminder: ThawReminder): number => reminder.freezerItems.reduce((sum, item) => sum + item.quantity, 0)

export const thawAmountFor = (reminder: ThawReminder) =>
  reminder.missingGrams === null
    ? null
    : thawAmount(reminder.missingGrams, reminder.pack, freezerTotal(reminder), reminder.thawYield ?? null)

// ¿Se sabe qué sacar sin preguntar? Con paquetes numerados, con cantidad conocida o con un solo envase.
export const canMoveDirectly = (reminder: ThawReminder): boolean =>
  reminder.packs.length > 0 || thawAmountFor(reminder) !== null || reminder.freezerItems.length === 1

// Pasa a la nevera lo que pide el aviso: lo usan «Pasar a la nevera» y «Ya lo saqué» de la notificación. false si algo
// falló; lo ya movido se queda (al recargar, el aviso desaparece porque ya hay algo fuera).
export async function moveThawReminder(householdId: string, reminder: ThawReminder): Promise<boolean> {
  const { packs, freezerItems } = reminder
  // Con paquetes numerados de esa comida se pasan justo esos envases, enteros. En serie: si uno falla se para.
  for (const pack of packs) {
    if ((await moveStock(householdId, pack.itemId, 'fridge')).error) return false
  }
  if (packs.length > 0) return true
  const amount = thawAmountFor(reminder)
  if (amount) {
    for (const part of pickFreezerItems(freezerItems, amount.grams)) {
      if ((await moveStockPart(householdId, part.itemId, part.grams, 'fridge')).error) return false
    }
    return true
  }
  if (freezerItems.length !== 1) return true
  return !(await moveStock(householdId, freezerItems[0].id, 'fridge')).error
}
