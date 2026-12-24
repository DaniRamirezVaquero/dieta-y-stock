import { moveStock, moveStockPart } from '@/lib/stock'
import { pickFreezerItems, thawAmount } from '@/lib/thawAmount'
import type { ThawReminder } from '@/lib/thawReminders'
import { yieldOfParts } from '@/lib/thawYield'

const freezerTotal = (reminder: ThawReminder): number => reminder.freezerItems.reduce((sum, item) => sum + item.quantity, 0)

export function thawAmountFor(reminder: ThawReminder) {
  if (reminder.missingGrams === null) return null
  const available = freezerTotal(reminder)
  let yieldRatio = reminder.thawYield ?? null
  // Con envases recongelados, la fracción depende de cuáles se saquen (los mismos que moverá moveThawReminder).
  if (yieldRatio !== null) {
    const parts = pickFreezerItems(reminder.freezerItems, Math.min(reminder.missingGrams, available)).map((part) => ({
      grams: part.grams,
      refrozen: reminder.freezerItems.find((item) => item.id === part.itemId)?.refrozen,
    }))
    yieldRatio = yieldOfParts(parts, yieldRatio)
  }
  return thawAmount(reminder.missingGrams, reminder.pack, available, yieldRatio)
}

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
