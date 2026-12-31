import type { Pack } from '@/lib/foodPack'
import type { StockItem } from '@/lib/stock'
import { formatNumber } from '@/lib/nutrition'
import { pluralizeUnit } from '@/lib/text'
import { frozenFromUseful, yieldOfParts } from '@/lib/thawYield'
import type { ThawReminder } from '@/lib/thawReminders'

export const PACK_TOLERANCE_G = 0.5
export type ThawAmount = {
  needed: number // gramos que pide el plan
  grams: number // lo que se saca: lo justo, como mucho lo del congelador
  available: number // gramos que hay en el congelador
  packs: number | null // paquetes enteros dentro de `grams` (0 si es menos de uno); null si no se conoce el paquete
  pack: Pack | null
  short: boolean // en el congelador hay menos de lo que hace falta
  frozenGrams: number | null // lo que pesa `grams` aún congelado (el stock va en peso útil); null si el alimento pesa igual
}
export type PartMove = { itemId: string; grams: number }

const wholePacks = (grams: number, pack: Pack): number => Math.floor((grams + PACK_TOLERANCE_G) / pack.grams)

// Lo justo: sale lo que pide el plan (sin redondear a paquetes), como mucho lo que hay. Con paquete conocido se
// cuentan los paquetes enteros que caben; el resto es parte de otro.
export function thawAmount(needed: number, pack: Pack | null, available: number, yieldRatio: number | null = null): ThawAmount {
  const grams = Math.min(needed, available)
  const frozenGrams = yieldRatio === null ? null : frozenFromUseful(grams, yieldRatio)
  return { needed, grams, available, packs: pack ? wholePacks(grams, pack) : null, pack, short: available < needed - PACK_TOLERANCE_G, frozenGrams }
}

const gramsText = (grams: number) => `${formatNumber(Math.round(grams))} g`

// Lo que se saca, en grande: «1 paquete + 90 g», «2 paquetes» o «200 g» (sin paquete conocido, o menos de uno).
export function thawAmountMain(amount: ThawAmount): string {
  const { pack, packs, grams, frozenGrams } = amount
  if (!pack || !packs) return frozenGrams === null ? gramsText(grams) : `Saca ${gramsText(frozenGrams)} congelados`
  const label = pluralizeUnit(packs, pack.name.toLowerCase())
  const rest = grams - packs * pack.grams
  return rest > PACK_TOLERANCE_G ? `${label} + ${gramsText(rest)}` : label
}

// Lo que ayuda a entenderlo, en secundario: el total («450 g en total», solo si el dato principal es en paquetes), de
// qué paquete sale lo que es menos de uno, lo que queda en el congelador, o «solo hay …» si no llega.
export function thawAmountDetail(amount: ThawAmount): string | null {
  const { pack, packs, grams, needed, available, short, frozenGrams } = amount
  if (short) return `solo hay ${gramsText(grams)} · hacen falta ${gramsText(needed)}`
  const parts: string[] = []
  // Con rendimiento, lo que se pesa congelado y lo útil: «540 g congelados · 450 g útiles».
  if (frozenGrams !== null && pack && packs) parts.push(`${gramsText(frozenGrams)} congelados · ${gramsText(grams)} útiles`)
  else if (frozenGrams !== null) parts.push(`${gramsText(grams)} útiles para la comida`)
  else if (pack && packs) parts.push(`${gramsText(grams)} en total`)
  if (pack && packs === 0) parts.push(`de un paquete de ${gramsText(pack.grams)}`)
  if (available - grams > PACK_TOLERANCE_G) parts.push(`quedan ${gramsText(available - grams)}`)
  return parts.length === 0 ? null : parts.join(' · ')
}

export function pickFreezerItems(items: StockItem[], grams: number): PartMove[] {
  const candidates = items.filter((item) => item.quantity > 0).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const one = candidates.filter((item) => item.quantity >= grams - PACK_TOLERANCE_G).sort((a, b) => a.quantity - b.quantity)[0]
  if (one) return [{ itemId: one.id, grams }]
  const largest = [...candidates].sort((a, b) => b.quantity - a.quantity || a.createdAt.localeCompare(b.createdAt))
  const moves: PartMove[] = []
  let remaining = grams
  for (const item of largest) {
    if (remaining <= 0) break
    const take = Math.min(item.quantity, remaining)
    moves.push({ itemId: item.id, grams: take })
    remaining -= take
  }
  return moves
}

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

// Lo que pesa lo que hay que sacar (congelado, si pierde agua), para resumirlo en una línea; null si no se sabe.
export function thawGrams(reminder: ThawReminder): number | null {
  if (reminder.packs.length > 0) return reminder.packs.reduce((sum, pack) => sum + pack.grams, 0)
  const amount = thawAmountFor(reminder)
  return amount ? (amount.frozenGrams ?? amount.grams) : null
}
