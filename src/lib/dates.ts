import { WEEKDAY_LABEL, WEEKDAY_SHORT, type Weekday } from './dietLabels'

const DAY_FORMAT = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

// «2026-10-24» → «24 oct 2026». Las fechas son cadenas YYYY-MM-DD: se formatean en UTC para no desplazar el día.
export function formatDay(isoDate: string): string {
  return DAY_FORMAT.format(new Date(`${isoDate}T00:00:00Z`)).replace(/\./g, '')
}

// Fecha local de hoy como YYYY-MM-DD.
export function todayISO(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

const MADRID_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' })

// Fecha de hoy en Madrid (YYYY-MM-DD): la que usa el servidor para los plazos, sea cual sea la zona del móvil.
export function todayInMadrid(now: Date = new Date()): string {
  return MADRID_DAY.format(now)
}

// Hasta esta hora el día sigue siendo el anterior (mejora 102); cada persona puede cambiarla (day_cutoffs).
export const DEFAULT_DAY_CUTOFF = '04:00'
export const MAX_DAY_CUTOFF = '06:00'

// VITE_DAY_CUTOFF solo lo ponen las pruebas (00:00), para que no dependan de la hora a la que se ejecutan.
export const defaultDayCutoff = (): string => (import.meta.env?.VITE_DAY_CUTOFF as string | undefined) ?? DEFAULT_DAY_CUTOFF

// El «ahora» con el que se decide qué es hoy. Antes del corte devuelve el último instante del día anterior: para la app
// ese día aún no ha terminado, todas sus comidas han llegado a su hora y nada del nuevo ha empezado.
export function dayClock(now: Date, cutoff: string = DEFAULT_DAY_CUTOFF): Date {
  const [hours, minutes] = cutoff.split(':').map(Number)
  if (now.getHours() * 60 + now.getMinutes() >= hours * 60 + minutes) return now
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 59)
}

const MS_PER_DAY = 86_400_000
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

const toUtc = (iso: string) => new Date(`${iso}T00:00:00Z`)

// «2026-02-30» no existe: Date lo desplaza a marzo y la ida y vuelta no coincide.
export function isValidISODate(text: string): boolean {
  if (!ISO_DATE.test(text)) return false
  const date = toUtc(text)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text
}

// addDays('2026-10-31', 1) → '2026-11-01'
export function addDays(iso: string, days: number): string {
  return new Date(toUtc(iso).getTime() + days * MS_PER_DAY).toISOString().slice(0, 10)
}

// Días enteros de `from` a `to` (negativo si `to` es anterior).
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / MS_PER_DAY)
}

// Lunes = 1 … domingo = 7.
export function isoWeekday(iso: string): Weekday {
  return (toUtc(iso).getUTCDay() || 7) as Weekday
}

export function mondayOf(iso: string): string {
  return addDays(iso, 1 - isoWeekday(iso))
}

// Hoy si es lunes; si no, el lunes siguiente.
export function defaultDietStart(todayIso: string): string {
  return isoWeekday(todayIso) === 1 ? todayIso : addDays(mondayOf(todayIso), 7)
}

const SHORT_FORMAT = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const shortDay = (iso: string) => SHORT_FORMAT.format(toUtc(iso)).replace(/\./g, '')

// «3 nov» si es del año de `todayIso`; si no, con año («24 oct 2025»).
export function formatDayRecent(iso: string, todayIso: string): string {
  return iso.slice(0, 4) === todayIso.slice(0, 4) ? shortDay(iso) : formatDay(iso)
}

// «Martes 3 nov».
export function formatDayLong(iso: string): string {
  return `${WEEKDAY_LABEL[isoWeekday(iso)]} ${shortDay(iso)}`
}

// «Mar 3 nov»: para listas apretadas.
export function formatDayShort(iso: string): string {
  return `${WEEKDAY_SHORT[isoWeekday(iso)]} ${shortDay(iso)}`
}

// «martes 3 nov»: para frases corridas, donde la mayúscula de formatDayLong sobra.
export function formatDayInline(iso: string): string {
  return `${WEEKDAY_LABEL[isoWeekday(iso)].toLowerCase()} ${shortDay(iso)}`
}

const DAYS_IN_WEEK = 7

// «15 dic – 28 dic», repitiendo el mes; con año en los dos si el rango cruza de año.
export function formatDayToDay(from: string, to: string): string {
  return from.slice(0, 4) === to.slice(0, 4) ? `${shortDay(from)} – ${shortDay(to)}` : `${formatDay(from)} – ${formatDay(to)}`
}

// Rango de fechas: «2–8 nov», «27 oct – 2 nov» o «28 dic 2026 – 3 ene 2027».
export function formatDateRange(from: string, to: string): string {
  if (from.slice(0, 4) !== to.slice(0, 4)) return `${formatDay(from)} – ${formatDay(to)}`
  if (from.slice(5, 7) === to.slice(5, 7)) return `${Number(from.slice(8))}–${shortDay(to)}`
  return `${shortDay(from)} – ${shortDay(to)}`
}

// Semana que empieza el lunes `monday`.
export function formatWeekRange(monday: string): string {
  return formatDateRange(monday, addDays(monday, DAYS_IN_WEEK - 1))
}
