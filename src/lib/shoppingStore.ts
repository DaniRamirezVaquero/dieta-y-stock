import type { StorageLocation } from '@/lib/catalogLabels'
import { addDays, todayISO } from '@/lib/dates'
import type { Food } from '@/lib/foods'
import type { NeedsResult } from '@/lib/shoppingNeeds'
import type { WeekPurchase } from '@/lib/stock'

// «Dónde guardar» (fase 19, parte C): tras la compra, propone nevera, congelador o despensa según el próximo uso.
// Lo que se usa hoy o mañana va a la nevera; lo de más adelante, al congelador si el alimento se congela.
export const FRIDGE_DAYS = 1

export type StoreReason = 'soon' | 'later' | 'noFreeze' | 'default'
export type StoreLine = {
  itemId: string
  foodId: string
  name: string
  grams: number
  current: StorageLocation
  proposed: StorageLocation
  // Primer día de la lista en que se usa el alimento (null si no hace falta).
  nextUse: string | null
  reason: StoreReason
  moved: boolean
  // Semana de la lista a la que pertenece la compra (el lunes).
  listWeek: string
  // De la carnicería: al congelador se reparte en paquetes numerados (fase 54).
  butcher: boolean
}

const COLLATOR = new Intl.Collator('es')

export function proposeLocation(
  food: Pick<Food, 'location' | 'keeping'>,
  nextUse: string | null,
  today: string,
): { location: StorageLocation; reason: StoreReason } {
  if (food.location === 'pantry' || food.location === 'freezer') return { location: food.location, reason: 'default' }
  if (food.keeping !== 'freezes') return { location: 'fridge', reason: 'noFreeze' }
  if (nextUse === null) return { location: food.location, reason: 'default' }
  if (nextUse <= addDays(today, FRIDGE_DAYS)) return { location: 'fridge', reason: 'soon' }
  return { location: 'freezer', reason: 'later' }
}

// Lo que hay que guardar: las compras intactas de hoy de todas las semanas de compra de la lista.
// Un envase que solo se ha movido de sitio sigue contando (se puede volver a elegir).
export function storeLines(input: {
  purchases: WeekPurchase[]
  foods: Map<string, Food>
  needs: NeedsResult
  today: string
}): StoreLine[] {
  const { purchases, foods, needs, today } = input
  const lines: StoreLine[] = []
  for (const purchase of purchases) {
    const food = foods.get(purchase.foodId)
    if (!food || purchase.touched || purchase.packed || purchase.leftover || todayISO(new Date(purchase.createdAt)) !== today) continue
    // Lo que se compra en su semana se usa dentro de ella; el resto, desde el primer día de la lista.
    const need =
      food.keeping === 'weekly' ? needs.byWeek.get(purchase.listWeek)?.get(food.id) : needs.needs.get(food.id)
    const nextUse = need?.firstDate ?? null
    const { location, reason } = proposeLocation(food, nextUse, today)
    lines.push({
      itemId: purchase.itemId,
      foodId: food.id,
      name: food.name,
      grams: purchase.grams,
      current: purchase.location,
      proposed: location,
      nextUse,
      reason,
      moved: purchase.moved,
      listWeek: purchase.listWeek,
      butcher: food.store === 'butcher',
    })
  }
  return lines.sort((a, b) => COLLATOR.compare(a.name, b.name))
}

// Lo que aún queda por colocar: sin traslado previo y con una propuesta distinta de donde está. Es lo que cuenta
// el contador del botón de la lista; la pantalla enseña las excepciones y, plegado, el resto. Si alguien deja a propósito algo donde estaba
// (propuesta «congelador», se queda en nevera), sigue contando: sin guardar la decisión no hay forma de saberlo.
export const pendingStoreLines = (lines: StoreLine[]): StoreLine[] =>
  lines.filter((line) => !line.moved && line.proposed !== line.current)

// Lo que se guarda de manera anormal y por eso se enseña en «Dónde guardar» (mejora 68): un congelable cuyo sitio
// depende de cuándo se usa (`soon`/`later`), lo que ya se movió a mano hoy (para poder corregirlo) y lo que no está
// donde la propuesta lo deja. Lo de la carnicería que va al congelador también se ve siempre: lleva paquetes que hay
// que numerar y pesar (fase 54). El resto va a su sitio de siempre y solo se ve en un resumen plegado.
export const isStoreException = (line: StoreLine): boolean =>
  line.reason === 'soon' || line.reason === 'later' || line.moved || line.proposed !== line.current || (line.butcher && line.proposed === 'freezer')

export function splitStoreLines(lines: StoreLine[]): { exceptions: StoreLine[]; usual: StoreLine[] } {
  return { exceptions: lines.filter(isStoreException), usual: lines.filter((line) => !isStoreException(line)) }
}

// Solo las líneas cuya ubicación elegida (o la propuesta, si no se tocó) no es la que ya tienen.
export function storeMoves(
  lines: StoreLine[],
  chosen: ReadonlyMap<string, StorageLocation>,
): Array<{ itemId: string; to: StorageLocation }> {
  return lines.flatMap((line) => {
    const to = chosen.get(line.itemId) ?? line.proposed
    return to === line.current ? [] : [{ itemId: line.itemId, to }]
  })
}
