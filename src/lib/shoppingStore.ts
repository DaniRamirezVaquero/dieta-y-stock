import type { StorageLocation } from '@/lib/catalogLabels'
import { addDays, todayISO } from '@/lib/dates'
import type { Food } from '@/lib/foods'
import type { NeedsResult } from '@/lib/shoppingNeeds'
import type { StockItem, WeekPurchase } from '@/lib/stock'

// «Dónde guardar» (fase 19, parte C): tras la compra, propone nevera, congelador o despensa según el próximo uso.
// Lo que se usa hoy o mañana va a la nevera; lo de más adelante, al congelador si el alimento se congela.
export const FRIDGE_DAYS = 1

export type StoreReason = 'soon' | 'later' | 'noFreeze' | 'default'
export type StoreLine = {
  // El primer envase de la línea (su clave) y todos los que se guardan con ella.
  itemId: string
  itemIds: string[]
  // Lo que ya había en casa antes de las compras de hoy, por sitio (issue 307).
  atHome: Array<{ location: StorageLocation; grams: number }>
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
const PLACES: readonly StorageLocation[] = ['fridge', 'pantry', 'freezer']

// Dónde entra una compra (issue 307): donde ya está lo fresco del alimento, para no partir el stock en dos sitios. Si no
// queda nada o está repartido, su sitio habitual. No cuentan el congelador ni lo que está fuera de paso (abierto que se
// guarda en otro sitio, descongelándose).
export function purchaseLocation(
  food: Pick<Food, 'id' | 'location' | 'openedLocation'>,
  stock: readonly StockItem[],
): StorageLocation {
  if (food.location === 'freezer') return food.location
  const places = new Set(
    stock
      .filter(
        (item) =>
          item.foodId === food.id &&
          item.location !== 'freezer' &&
          !item.thawedOn &&
          !(item.openedOn && item.location === food.openedLocation && food.openedLocation !== food.location),
      )
      .map((item) => item.location),
  )
  const [only] = places
  return places.size === 1 ? only : food.location
}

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
  stock: readonly StockItem[]
  today: string
}): StoreLine[] {
  const { purchases, foods, needs, stock, today } = input
  const bought = purchases.filter((purchase) => todayISO(new Date(purchase.createdAt)) === today)
  const boughtIds = new Set(bought.map((purchase) => purchase.itemId))
  const before = stock.filter((item) => !boughtIds.has(item.id))
  const lines: StoreLine[] = []
  // Dos compras iguales del mismo alimento son una sola línea: por separado no se distinguían.
  const merged = new Map<string, StoreLine>()
  for (const purchase of bought) {
    const food = foods.get(purchase.foodId)
    if (!food || purchase.touched || purchase.packed || purchase.leftover) continue
    // Lo que se compra en su semana se usa dentro de ella; el resto, desde el primer día de la lista.
    const need =
      food.keeping === 'weekly' ? needs.byWeek.get(purchase.listWeek)?.get(food.id) : needs.needs.get(food.id)
    const nextUse = need?.firstDate ?? null
    const place = purchaseLocation(food, before)
    const { location, reason } =
      place === food.location ? proposeLocation(food, nextUse, today) : { location: place, reason: 'default' as const }
    // La carnicería no se junta: sus paquetes se reparten compra a compra.
    const butcher = food.store === 'butcher'
    const key = butcher ? purchase.itemId : [food.id, purchase.location, location, purchase.moved].join(':')
    const same = merged.get(key)
    if (same) {
      same.itemIds.push(purchase.itemId)
      same.grams = Math.round((same.grams + purchase.grams) * 100) / 100
      continue
    }
    const line: StoreLine = {
      itemId: purchase.itemId,
      itemIds: [purchase.itemId],
      atHome: PLACES.flatMap((at) => {
        const grams = before
          .filter((item) => item.foodId === food.id && item.location === at)
          .reduce((total, item) => total + item.quantity, 0)
        return grams > 0 ? [{ location: at, grams: Math.round(grams * 100) / 100 }] : []
      }),
      foodId: food.id,
      name: food.name,
      grams: purchase.grams,
      current: purchase.location,
      proposed: location,
      nextUse,
      reason,
      moved: purchase.moved,
      listWeek: purchase.listWeek,
      butcher,
    }
    merged.set(key, line)
    lines.push(line)
  }
  return lines.sort((a, b) => COLLATOR.compare(a.name, b.name))
}

// Lo que aún queda por colocar: sin traslado previo y con una propuesta distinta de donde está, o de la carnicería
// camino del congelador y con uso previsto (lleva paquetes que numerar y pesar, fase 54). Es a la vez el contador del
// botón de la lista y lo que «Dónde guardar» enseña a la vista (#310): si no coinciden, el número no se entiende. Si
// alguien deja a propósito algo donde estaba (propuesta «congelador», se queda en nevera), sigue contando: sin guardar
// la decisión no hay forma de saberlo.
export const isPendingStoreLine = (line: StoreLine): boolean =>
  !line.moved && (line.proposed !== line.current || (line.butcher && line.proposed === 'freezer' && line.nextUse !== null))

export const pendingStoreLines = (lines: StoreLine[]): StoreLine[] => lines.filter(isPendingStoreLine)

// Lo demás (ya en su sitio o ya movido hoy) va plegado, por si hay que corregir algo a mano.
export function splitStoreLines(lines: StoreLine[]): { pending: StoreLine[]; placed: StoreLine[] } {
  return { pending: pendingStoreLines(lines), placed: lines.filter((line) => !isPendingStoreLine(line)) }
}

// Solo las líneas cuya ubicación elegida (o la propuesta, si no se tocó) no es la que ya tienen.
export function storeMoves(
  lines: StoreLine[],
  chosen: ReadonlyMap<string, StorageLocation>,
): Array<{ itemId: string; to: StorageLocation }> {
  return lines.flatMap((line) => {
    const to = chosen.get(line.itemId) ?? line.proposed
    return to === line.current ? [] : line.itemIds.map((itemId) => ({ itemId, to }))
  })
}
