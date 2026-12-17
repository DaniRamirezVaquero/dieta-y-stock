const PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Madrid',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

// La Edge Function corre en UTC y la lógica de la app lee la hora local del `Date`: esta fecha tiene como hora local la
// de Madrid, sea cual sea la zona de la máquina. Solo sirve para esa lógica, no como instante.
export function madridNow(now: Date = new Date()): Date {
  const parts = PARTS.formatToParts(now)
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((item) => item.type === type)?.value)
  return new Date(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'))
}
