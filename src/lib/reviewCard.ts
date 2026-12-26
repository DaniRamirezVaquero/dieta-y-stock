import { daysBetween, formatDayInline, formatDayLong, formatDayRecent } from '@/lib/dates'
import { GIRTH_FIELDS } from '@/lib/girths'
import type { Measurement } from '@/lib/profiles'
import { balanceCycleStart } from '@/lib/progressBalance'
import type { ProgressPhoto } from '@/lib/progressPhotos'
import type { ReviewWizardDraft } from '@/lib/reviewDraft'

// La tarjeta «Revisión» de Progreso: una fecha y dos partes, «Medidas» y «Cómo ha ido». Lógica pura.
export type PartState = 'idle' | 'now' | 'done'
export type ReviewPart = { detail: string; state: PartState; action: string | null }
export type ReviewTag = 'today' | 'overdue' | 'missing' | 'done' | null
export type ReviewCardView = {
  sub: string
  tag: ReviewTag
  // Resaltada: hay algo que hacer (toca, está a medias o falta una parte).
  ring: boolean
  // «Apuntar peso de hoy» cede el protagonismo a la tarjeta.
  quiet: boolean
  measures: ReviewPart
  balance: ReviewPart | null
}

type Input = {
  today: string
  nextReviewOn: string | null
  // Solo la propia persona hace la revisión y ve «Cómo ha ido».
  own: boolean
  measurements: readonly Measurement[]
  photos: readonly ProgressPhoto[]
  reviewedOn: readonly string[]
  draft: ReviewWizardDraft | null
  // Hay una propuesta de kcal que se decidirá dentro de «Cómo ha ido».
  proposal: boolean
}

const MEASURES_TEXT = 'Báscula, perímetros y fotos'
const BALANCE_TEXT = 'Últimas 4 semanas · 2 minutos'

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`
const list = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`)
const girthCount = (item: Measurement) => GIRTH_FIELDS.filter(({ key }) => item[key] !== null && item[key] !== undefined).length
const latest = (days: readonly string[]) => days.reduce<string | null>((found, day) => (!found || day > found ? day : found), null)

// Un peso suelto («Apuntar peso de hoy», el reloj) no es una revisión de medidas: hace falta báscula, perímetros o fotos.
const isReview = (item: Measurement) => item.source === 'tanita' || item.source === 'renpho' || girthCount(item) > 0

// «Báscula, 2 perímetros y 3 fotos»: lo apuntado un día.
export function measuredSummary(measurement: Measurement | null, photoCount: number): string {
  const girths = measurement ? girthCount(measurement) : 0
  const scale = !measurement ? null : measurement.source === 'renpho' ? 'RENPHO' : measurement.source === 'tanita' ? 'Báscula' : 'peso'
  return list([...(scale ? [scale] : []), ...(girths ? [plural(girths, 'perímetro', 'perímetros')] : []), ...(photoCount ? [plural(photoCount, 'foto', 'fotos')] : [])])
}

function draftDetail(draft: ReviewWizardDraft): string {
  const filled = (values: Record<string, string>) => Object.values(values).filter((value) => value.trim() !== '').length
  const scale = filled(draft.tanita)
  const girths = filled(draft.girths)
  const parts = [
    ...(scale ? [`${plural(scale, 'cifra', 'cifras')} de la báscula`] : []),
    ...(girths ? [plural(girths, 'perímetro', 'perímetros')] : []),
    ...(draft.photos.length ? [plural(draft.photos.length, 'foto', 'fotos')] : []),
  ]
  return `A medias: tienes un borrador de hoy en este móvil${parts.length ? `, con ${list(parts)}` : ''}`
}

function dateLine(nextReviewOn: string | null, today: string): string {
  if (!nextReviewOn) return 'Aún sin fecha'
  const days = daysBetween(today, nextReviewOn)
  if (days === 0) return formatDayLong(today)
  if (days < 0) return `Pendiente desde el ${formatDayInline(nextReviewOn)}`
  return `Próxima: ${formatDayInline(nextReviewOn)} · ${days === 1 ? 'mañana' : `en ${days} días`}`
}

export function reviewCardView({ today, nextReviewOn, own, measurements, photos, reviewedOn, draft, proposal }: Input): ReviewCardView {
  const start = balanceCycleStart(nextReviewOn, today)
  const measuredOn = latest([...measurements.filter(isReview).map((item) => item.measuredOn), ...photos.map((photo) => photo.takenOn)])
  const balancedOn = own ? latest(reviewedOn) : null
  const measured = measuredOn !== null && measuredOn >= start
  const balanced = balancedOn !== null && balancedOn >= start
  const due = nextReviewOn !== null && nextReviewOn <= today
  const pending = own && draft !== null
  const complete = measured && balanced && (measuredOn === today || balancedOn === today)
  const missing = !pending && own && measured && !balanced
  const done = !pending && complete
  const calls = pending || (own && due && !done && !missing)

  const measuresDone = !pending && (missing || done || measuredOn === today)
  const balanceDone = done || balancedOn === today || (due && balanced)
  const when = (day: string) => (day === today ? 'hoy' : `el ${formatDayRecent(day, today)}`)
  const lastTime = (day: string | null, never: string) => (day ? `Última vez: ${formatDayRecent(day, today)}` : never)

  let measures: ReviewPart
  if (pending && draft) measures = { detail: draftDetail(draft), state: 'now', action: 'Seguir donde lo dejé' }
  else if (measuresDone && measuredOn) {
    const measurement = measurements.find((item) => item.measuredOn === measuredOn && isReview(item)) ?? null
    const summary = measuredSummary(measurement, photos.filter((photo) => photo.takenOn === measuredOn).length)
    measures = { detail: `Hechas ${when(measuredOn)}: ${summary}`, state: 'done', action: null }
  } else if (calls) measures = { detail: `${MEASURES_TEXT}. Cada paso se puede saltar.`, state: 'now', action: 'Apuntar medidas' }
  else measures = { detail: lastTime(measuredOn, MEASURES_TEXT), state: 'idle', action: null }

  const suffix = proposal ? ' · propone un ajuste de kcal' : ''
  let balance: ReviewPart | null = null
  if (own) {
    if (missing) balance = { detail: `${BALANCE_TEXT}${suffix}`, state: 'now', action: 'Ver cómo ha ido' }
    else if (balanceDone && balancedOn) balance = { detail: `Vista ${when(balancedOn)}${suffix}`, state: 'done', action: null }
    else balance = { detail: `${due || pending ? BALANCE_TEXT : lastTime(balancedOn, BALANCE_TEXT)}${suffix}`, state: 'idle', action: null }
  }

  const tag: ReviewTag = missing ? 'missing' : done ? 'done' : due ? (nextReviewOn === today ? 'today' : 'overdue') : null
  const sub =
    missing && measuredOn === today && nextReviewOn && nextReviewOn > today
      ? `${formatDayLong(today)} · la próxima, el ${formatDayRecent(nextReviewOn, today)}`
      : dateLine(nextReviewOn, today)
  const ring = calls || missing
  return { sub, tag, ring, quiet: ring || done, measures, balance }
}
