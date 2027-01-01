import type { NoticeLevel } from '@/components/Notice'
import type { Compensation } from '@/lib/compensation'
import { proteinTitle, shakeReason, shakeTitle, type DayWarning } from '@/lib/dayWarnings'
import { formatDecimal } from '@/lib/decimal'
import { MEAL_ORDER, mealWithArticle, type MealType } from '@/lib/dietLabels'
import { missingFragment, missingListPath, type MissingShopping } from '@/lib/missingShopping'
import { targetFit } from '@/lib/targetTolerance'
import { staleText } from '@/lib/presenceAge'
import { thawGrams } from '@/lib/thawAmount'
import { thawHeadline, type ThawReminder } from '@/lib/thawReminders'
import { pendingPath, type DayScope } from '@/routes/paths'

// Los avisos de «Hoy», uno por asunto y por orden de urgencia. Puro.

export type NoticeKind = 'thaw' | 'missing' | 'excess' | 'protein' | 'shake' | 'meals' | 'scraps' | 'stale'

// A dónde lleva: a otra pantalla, a la propuesta de aligerar o a una tarjeta de comida de esta.
export type NoticeTarget = { type: 'path'; to: string } | { type: 'compensation' } | { type: 'meal'; meal: MealType }

export type TodayNotice = {
  key: string
  level: NoticeLevel
  kind: NoticeKind
  title: string
  detail: string
  target: NoticeTarget
}

type Input = {
  thaw: ThawReminder[]
  missing: MissingShopping
  // La propuesta de aligerar de quien mira, si la hay a la vista.
  offer: Compensation | null
  // Ya filtrados por lo que se ve y lo que pide atención (`shownWarnings`, `needsAttention`).
  warnings: DayWarning[]
  mealCount: number
  // Nombre de cada resto por revisar (issue 420), el más antiguo primero.
  scraps?: string[]
  // Lo «hay / no hay» pasado de días (#280), lo que más lleva primero.
  stale?: Array<{ name: string; days: number }>
  selfId: string | null
  today: string
  scope: DayScope
}

const NAMED_MISSING = 2

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)
const list = (items: string[]): string => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items.at(-1)}`)

// Cuánto sacar de cada cosa: «300 g» si solo hay una (su nombre ya está en el título), «Pechuga 300 g, merluza 150 g
// y 1 más» si hay varias. Vacío si no se sabe ninguna cantidad.
function thawAmounts(thaw: ThawReminder[]): string {
  const items = thaw.map((reminder) => ({ name: reminder.name, grams: thawGrams(reminder) }))
  if (items.every((item) => item.grams === null)) return ''
  const gramsText = (grams: number) => `${formatDecimal(grams, 0)} g`
  if (items.length === 1) return gramsText(items[0].grams!)
  return namesList(items.map((item) => (item.grams === null ? item.name : `${item.name} ${gramsText(item.grams)}`)))
}

// «Para el almuerzo y la cena de hoy», «…de hoy, y el desayuno de mañana», con las cantidades delante.
function thawDetail(thaw: ThawReminder[], today: string): string {
  const days = [
    { when: 'hoy', reminders: thaw.filter((item) => item.date === today) },
    { when: 'mañana', reminders: thaw.filter((item) => item.date !== today) },
  ]
  const parts = days.flatMap(({ when, reminders }) => {
    const meals = MEAL_ORDER.filter((meal) => reminders.some((item) => item.meal === meal))
    return meals.length > 0 ? [`${list(meals.map(mealWithArticle))} de ${when}`] : []
  })
  const when = `para ${parts.join(', y ')}`
  const amounts = thawAmounts(thaw)
  return amounts ? `${amounts} · ${when}` : capitalize(when)
}

// «Leche, huevos y 2 más».
function namesList(names: string[]): string {
  const shown = names.slice(0, NAMED_MISSING).map((name, index) => (index === 0 ? capitalize(name) : lowerFirst(name)))
  const rest = names.length - shown.length
  return rest > 0 ? `${shown.join(', ')} y ${rest} más` : list(shown)
}

function missingNotice(missing: MissingShopping, today: string): TodayNotice[] {
  const onToday = missing.today.length > 0
  const items = onToday ? missing.today : missing.tomorrow
  const title = missingFragment(items.length, onToday ? 'hoy' : 'mañana')
  if (title === null) return []
  const later = onToday ? missing.tomorrow.length : 0
  const names = namesList(items.map((item) => item.name))
  const also = later > 0 ? ` · mañana, ${later === 1 ? '1 cosa' : `${later} cosas`}` : ''
  const to = missingListPath(missing, today)
  return [{ key: 'missing', level: 'attention', kind: 'missing', title: capitalize(title), detail: `${names}${also}`, target: { type: 'path', to } }]
}

// Qué ofrece la propuesta de aligerar, en una frase.
function offerDetail(offer: Compensation): string {
  if (offer.meals.some((meal) => meal.light)) return 'Puedes aligerar y cenar ligero'
  if (targetFit(offer.afterKcal, offer.targetKcal) === 'above') return 'Puedes acercarlo aligerando lo que queda'
  return 'Puedes aligerar lo que queda'
}

function warningNotice(warning: DayWarning, selfId: string | null, scope: DayScope): TodayNotice {
  const self = warning.userId === selfId
  const base = { key: warning.key, level: 'attention' as const }
  const toPending: NoticeTarget = { type: 'path', to: `${pendingPath(scope)}#pending-warnings` }
  if (warning.kind === 'protein_low') {
    const forecast = `~${formatDecimal(warning.forecastG, 0)} g de ${formatDecimal(warning.targetG, 0)}`
    return {
      ...base,
      kind: 'protein',
      title: proteinTitle(self, warning.name),
      detail: `${self ? 'Vas a quedarte' : 'Va a quedarse'} en ${forecast}`,
      target: { type: 'meal', meal: warning.meal },
    }
  }
  if (warning.kind === 'shortfall') {
    const grams = `${formatDecimal(warning.grams, 0)} g`
    return { ...base, kind: 'protein', title: proteinTitle(self, warning.name), detail: `${self ? 'Te' : 'Le'} faltan ${grams} hoy`, target: toPending }
  }
  return { ...base, kind: 'shake', title: shakeTitle(self, warning.name), detail: capitalize(shakeReason(warning, true)), target: toPending }
}

export function todayNotices({ thaw, missing, offer, warnings, mealCount, scraps = [], stale = [], selfId, today, scope }: Input): TodayNotice[] {
  const pending = pendingPath(scope)
  // El batido de quien ya sale por la proteína no se repite: es su causa, y «Pendientes» lo explica.
  const short = new Set(warnings.filter((warning) => warning.kind !== 'shake').map((warning) => warning.userId))
  const thawed: TodayNotice[] =
    thaw.length > 0
      ? [{ key: 'thaw', level: 'attention', kind: 'thaw', title: thawHeadline(thaw), detail: thawDetail(thaw, today), target: { type: 'path', to: `${pending}#pending-thaw` } }]
      : []
  const excess: TodayNotice[] = offer
    ? [
        {
          key: 'excess',
          level: 'attention',
          kind: 'excess',
          title: `Hoy vas a pasarte ~${formatDecimal(offer.forecastKcal - offer.targetKcal, 0)} kcal`,
          detail: offerDetail(offer),
          target: { type: 'compensation' },
        },
      ]
    : []
  const meals: TodayNotice[] =
    mealCount > 0
      ? [
          {
            key: 'meals',
            level: 'note',
            kind: 'meals',
            title: `${mealCount} ${mealCount === 1 ? 'comida' : 'comidas'} por confirmar`,
            detail: 'De días anteriores',
            target: { type: 'path', to: `${pending}#pending-meals` },
          },
        ]
      : []
  const review: TodayNotice[] =
    stale.length > 0
      ? [
          {
            key: 'stale',
            level: 'note',
            kind: 'stale',
            title: stale.length === 1 ? `Revisa: ${stale[0].name}` : `${stale.length} alimentos por revisar`,
            detail:
              stale.length === 1
                ? staleText(stale[0].days)
                : `${stale[0].name} lleva ${stale[0].days} días sin renovarse, y ${stale.length - 1} más`,
            target: { type: 'path', to: `${pending}#pending-review` },
          },
        ]
      : []
  const leftovers: TodayNotice[] =
    scraps.length > 0
      ? [
          {
            key: 'scraps',
            level: 'note',
            kind: 'scraps',
            title: `${scraps.length} ${scraps.length === 1 ? 'resto' : 'restos'} por revisar`,
            detail: scraps.length > 1 ? `${scraps[0]} y ${scraps.length - 1} más` : scraps[0],
            target: { type: 'path', to: `${pending}#pending-scraps` },
          },
        ]
      : []
  return [
    ...thawed,
    ...missingNotice(missing, today),
    ...excess,
    ...warnings
      .filter((warning) => warning.kind !== 'shake' || !short.has(warning.userId))
      .map((warning) => warningNotice(warning, selfId, scope)),
    ...review,
    ...meals,
    ...leftovers,
  ]
}
