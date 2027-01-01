import { moveStock, moveStockPart } from '@/lib/stock'
import { isScrap } from '@/lib/isScrap'
import { keepStockScraps } from '@/lib/stockScraps'
import { pickFreezerItems, thawAmountFor } from '@/lib/thawAmount'
import { frozenFromUseful } from '@/lib/thawYield'
import type { ThawReminder } from '@/lib/thawReminders'

// ¿Se sabe qué sacar sin preguntar? Con paquetes numerados, con cantidad conocida o con un solo envase.
export const canMoveDirectly = (reminder: ThawReminder): boolean =>
  reminder.packs.length > 0 || thawAmountFor(reminder) !== null || reminder.freezerItems.length === 1

// Issue 420: lo que quedaría en el congelador es un resto. `rest` y `out` (lo que saldría en total si se saca también)
// van en peso congelado; lo recongelado ya pesa lo que rinde.
export type ThawScrap = { itemId: string; rest: number; out: number }

export function thawScrap(reminder: ThawReminder): ThawScrap | null {
  // Ni paquetes numerados ni platos: ahí se sacan envases enteros.
  if (reminder.kind !== 'food' || reminder.packs.length > 0) return null
  const amount = thawAmountFor(reminder)
  if (!amount) return null
  const last = pickFreezerItems(reminder.freezerItems, amount.grams).at(-1)
  const item = reminder.freezerItems.find((candidate) => candidate.id === last?.itemId)
  if (!last || !item) return null
  const left = item.quantity - last.grams
  if (!isScrap(left, last.grams, reminder.food)) return null
  const ratio = reminder.thawYield ?? null
  const rest = ratio === null || item.refrozen ? left : frozenFromUseful(left, ratio)
  return { itemId: item.id, rest, out: (amount.frozenGrams ?? amount.grams) + rest }
}

// `takeAll`: ese envase sale entero. `keep`: se saca lo justo y lo que queda no se vuelve a preguntar.
type ScrapAnswer = { takeAll?: string; keep?: string }

// `ids`: los envases que han quedado en la nevera, para poder deshacerlo (también si algo falló a medias).
export type ThawMoved = { ok: boolean; ids: string[] }

// Pasa a la nevera lo que pide el aviso: lo usan «Pasar a la nevera» y «Ya lo saqué» de la notificación. `ok` false si
// algo falló; lo ya movido se queda (al recargar, el aviso desaparece porque ya hay algo fuera).
export async function moveThawReminder(householdId: string, reminder: ThawReminder, { takeAll, keep }: ScrapAnswer = {}): Promise<ThawMoved> {
  const { packs, freezerItems } = reminder
  const ids: string[] = []
  const whole = async (itemId: string): Promise<boolean> => {
    if ((await moveStock(householdId, itemId, 'fridge')).error) return false
    ids.push(itemId)
    return true
  }
  // Con paquetes numerados de esa comida se pasan justo esos envases, enteros. En serie: si uno falla se para.
  for (const pack of packs) {
    if (!(await whole(pack.itemId))) return { ok: false, ids }
  }
  if (packs.length > 0) return { ok: true, ids }
  const amount = thawAmountFor(reminder)
  if (amount) {
    for (const part of pickFreezerItems(freezerItems, amount.grams)) {
      if (part.itemId === takeAll) {
        if (!(await whole(part.itemId))) return { ok: false, ids }
      } else {
        const { data, error } = await moveStockPart(householdId, part.itemId, part.grams, 'fridge')
        if (error) return { ok: false, ids }
        ids.push(data ?? part.itemId)
      }
    }
    // Si no se puede recordar, ya se preguntará en «Pendientes»: no es un fallo del movimiento.
    if (keep) await keepStockScraps(householdId, [keep])
    return { ok: true, ids }
  }
  if (freezerItems.length !== 1) return { ok: true, ids }
  return { ok: await whole(freezerItems[0].id), ids }
}
