import type { StorageLocation } from '@/lib/catalogLabels'
import { daysBetween } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import type { ScrapGroup } from '@/lib/stockScraps'

const PLACE: Record<StorageLocation, { in: string; of: string }> = {
  fridge: { in: 'en la nevera', of: 'de la nevera' },
  freezer: { in: 'en el congelador', of: 'del congelador' },
  pantry: { in: 'en la despensa', of: 'de la despensa' },
}
const WEEK_DAYS = 7
// La casa cuenta sus días con la hora de Madrid.
const MADRID_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' })
const WEEKDAY = new Intl.DateTimeFormat('es-ES', { weekday: 'long', timeZone: 'UTC' })
const MONTH_DAY = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', timeZone: 'UTC' })

// «Quedan 20 g en la nevera.» o «Quedan 25 g en 2 envases de la nevera.».
export function scrapText({ grams, location, itemIds }: ScrapGroup): string {
  const where = itemIds.length > 1 ? `en ${itemIds.length} envases ${PLACE[location].of}` : PLACE[location].in
  return `Quedan ${formatDecimal(grams)}\u00a0g ${where}.`
}

// «Desde hoy», «Desde ayer», «Desde el lunes 28» y, de hace más de una semana, «Desde el 12 de diciembre».
export function scrapSinceText(since: string, today: string): string {
  const day = MADRID_DAY.format(new Date(since))
  const days = daysBetween(day, today)
  if (days <= 0) return 'Desde hoy'
  if (days === 1) return 'Desde ayer'
  const date = new Date(`${day}T12:00:00Z`)
  if (days > WEEK_DAYS) return `Desde el ${MONTH_DAY.format(date)}`
  return `Desde el ${WEEKDAY.format(date)} ${date.getUTCDate()}`
}
