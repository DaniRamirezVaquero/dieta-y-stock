import { formatDecimal } from '@/lib/decimal'
import type { StorageLocation } from '@/lib/catalogLabels'
import { LOCATION_FROM, LOCATION_IN, type StockNotice } from '@/lib/stockView'

export type OpenedStock = Extract<StockNotice, { kind: 'opened' }>
export type PreparedStock = Extract<StockNotice, { kind: 'prepared' }>

// Los envases abiertos de un alimento en un sitio: una sola fila en la tarjeta de comida.
export type OpenedGroup = {
  key: string
  foodId: string
  foodName: string
  location: StorageLocation
  // El primero es el que se acaba con «Solo uno»: del que queda poco y, entre iguales, el de fecha más cercana.
  items: OpenedStock[]
  quantity: number
  // Pide hacer algo: se estropea o queda tan poco que se pregunta si se acabó. Va a la vista.
  urgent: boolean
  low: boolean
}

// '9' va detrás de cualquier fecha ISO: sin fecha límite, al final.
const byUrgency = (a: OpenedStock, b: OpenedStock) =>
  Number(b.low) - Number(a.low) || (a.deadline ?? '9').localeCompare(b.deadline ?? '9') || a.quantity - b.quantity

export function groupOpened(notices: StockNotice[]): OpenedGroup[] {
  const groups = new Map<string, OpenedStock[]>()
  for (const notice of notices) {
    if (notice.kind !== 'opened') continue
    const key = `${notice.foodId}-${notice.location}`
    groups.set(key, [...(groups.get(key) ?? []), notice])
  }
  return [...groups].map(([key, items]) => {
    const sorted = [...items].sort(byUrgency)
    const low = sorted.some((item) => item.low)
    return {
      key,
      foodId: sorted[0].foodId,
      foodName: sorted[0].foodName,
      location: sorted[0].location,
      items: sorted,
      quantity: sorted.reduce((sum, item) => sum + item.quantity, 0),
      urgent: low || sorted.some((item) => item.perishable),
      low,
    }
  })
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

// La fecha (la del envase que antes caduca) va aparte para pintarla como aviso.
// `ask`: se ofrece «¿Se acabó?». `eaten`: la comida ya está confirmada y las fechas sobran.
// `placed`: dice dónde está aunque lleve fecha (el mismo alimento sale en dos sitios).
export function openedRowText(group: OpenedGroup, { ask, eaten, placed }: { ask: boolean; eaten: boolean; placed: boolean }) {
  const count = group.items.length
  const several = count > 1 ? `${count} abiertos` : null
  const grams = `${formatDecimal(group.quantity)}\u00a0g`
  const where = capitalize(LOCATION_IN[group.location])
  if (eaten) return { due: null, detail: [where, several, `quedan ${grams}`].filter(Boolean).join(' · ') }

  const missingG = group.items.find((item) => item.missing !== null)?.missing ?? null
  const missing = missingG === null ? null : `faltan ${formatDecimal(missingG, 0)}\u00a0g`
  const dated = group.items
    .filter((item) => item.perishable && item.deadlineText !== null)
    .sort((a, b) => (a.deadline ?? '').localeCompare(b.deadline ?? ''))[0]
  const little = several ?? (ask ? 'queda poco' : null)
  if (dated?.deadlineText) {
    return { due: capitalize(dated.deadlineText), detail: [placed ? where.toLowerCase() : null, little, grams, missing].filter(Boolean).join(' · ') }
  }
  if (ask) return { due: null, detail: [where, little, grams, missing].filter(Boolean).join(' · ') }
  return { due: null, detail: [where, several, 'úsalo antes de abrir otro', missing].filter(Boolean).join(' · ') }
}

// La línea que pliega lo que solo informa. `opened`: sitio y número de envases de las filas de envases abiertos.
export function foldText(infos: { opened?: { location: StorageLocation; count: number } }[], below: boolean): string {
  const opened = infos.flatMap((info) => (info.opened ? [info.opened] : []))
  if (opened.length === infos.length) {
    const total = opened.reduce((sum, item) => sum + item.count, 0)
    const same = opened.every((item) => item.location === opened[0].location)
    return `Usa antes los ${total} abiertos${same ? ` ${LOCATION_FROM[opened[0].location]}` : ''}`
  }
  return `${infos.length} avisos${below ? ' más' : ''}`
}
