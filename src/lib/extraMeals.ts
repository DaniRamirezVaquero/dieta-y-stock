import { isValidISODate } from '@/lib/dates'
import type { MealType } from '@/lib/dietLabels'
import { EMPTY_DRAFT, draftMacros, draftSource, isEmptyDraft, type EstimateDraft } from '@/lib/mealEstimateDraft'
import type { EstimateSource } from '@/lib/mealLogs'
import { DEFAULT_MEAL_TIMES, mealTimeOf, type MealTimes } from '@/lib/mealSchedule'
import { addMacros, macrosOfGrams, scaleMacros, ZERO_MACROS, type Macros } from '@/lib/nutrition'
import { LIMITS, TEXT_MAX } from '../../supabase/functions/_shared/mealEstimate.ts'

// Comida puntual (fase 48): un hueco nuevo con su hora que no sustituye a ninguna comida del plan. Todo lo de aquí es
// puro; la base de datos y las RPC están en extraMealsApi.ts.

export type ExtraSource = 'foods' | 'estimate'
export type ExtraItem = { foodId: string; grams: number }
// Lo que no había en casa al confirmar a esa persona.
export type ExtraMissing = { foodId: string; quantity: number }
export type ExtraMealPerson = {
  userId: string
  source: ExtraSource
  // Alimentos de casa (solo con source 'foods').
  items: ExtraItem[]
  // Guardados: los de alimentos los calcula el cliente, los de estimación son lo escrito. null = no calculables.
  macros: Macros | null
  // Solo con source 'estimate'.
  estimate: { text: string | null; source: EstimateSource } | null
  missing: ExtraMissing[]
  // null = pendiente.
  confirmedAt: string | null
}
export type ExtraMeal = {
  id: string
  date: string
  // «HH:MM», hora local de la casa.
  time: string
  name: string | null
  // Fuera de casa: solo estimación, no gasta stock.
  away: boolean
  createdBy: string | null
  people: ExtraMealPerson[]
}

// Etiquetas (PRD: «Puntual» / «Fuera»).
export const EXTRA_TAG = 'Puntual'
export const EXTRA_AWAY_TAG = 'Fuera'
export const EXTRA_DEFAULT_TITLE = 'Comida puntual'
export const extraTag = (extra: Pick<ExtraMeal, 'away'>): string => (extra.away ? EXTRA_AWAY_TAG : EXTRA_TAG)
export const extraTitle = (extra: Pick<ExtraMeal, 'name'>): string => extra.name ?? EXTRA_DEFAULT_TITLE

// Límites que valida la RPC (`save_extra_meal`).
export const EXTRA_NAME_MAX = 80
export const EXTRA_GRAMS_MAX = 20000
export const EXTRA_ITEMS_MAX = 50
export const EXTRA_PEOPLE_MAX = 10
const DATE_PAST_DAYS = 3650
const DATE_FUTURE_DAYS = 365

// --------------------------------------------------------------------------------------------------------------
// Filas con embed → tipos
// --------------------------------------------------------------------------------------------------------------

type Numeric = number | string | null
export type ExtraMealRow = {
  id: string
  plan_date: string
  meal_time: string
  name: string | null
  away: boolean
  created_by: string | null
  extra_meal_people: Array<{
    user_id: string
    source: string
    kcal: Numeric
    protein_g: Numeric
    carbs_g: Numeric
    fat_g: Numeric
    estimate_text: string | null
    estimate_source: string | null
    missing: unknown
    confirmed_at: string | null
    extra_meal_items: Array<{ food_id: string; grams: number | string }>
  }>
}

const ESTIMATE_SOURCES: readonly EstimateSource[] = ['google', 'gemini_app', 'manual', 'sizes', 'agente']

function parseMissing(raw: unknown): ExtraMissing[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((item): ExtraMissing[] => {
    if (typeof item !== 'object' || item === null) return []
    const { food_id: foodId, quantity } = item as Record<string, unknown>
    const amount = Number(quantity)
    return typeof foodId === 'string' && Number.isFinite(amount) && amount > 0 ? [{ foodId, quantity: amount }] : []
  })
}

const byKey = <T>(key: (item: T) => string) => (a: T, b: T) => key(a).localeCompare(key(b))

export function toExtraMeal(row: ExtraMealRow): ExtraMeal {
  return {
    id: row.id,
    date: row.plan_date,
    time: row.meal_time.slice(0, 5),
    name: row.name,
    away: row.away,
    createdBy: row.created_by,
    people: row.extra_meal_people
      .map((person): ExtraMealPerson => {
        const source: ExtraSource = person.source === 'estimate' ? 'estimate' : 'foods'
        const estimateSource = ESTIMATE_SOURCES.find((item) => item === person.estimate_source) ?? 'manual'
        return {
          userId: person.user_id,
          source,
          items: person.extra_meal_items
            .map((item) => ({ foodId: item.food_id, grams: Number(item.grams) }))
            .sort(byKey((item) => item.foodId)),
          macros:
            person.kcal === null
              ? null
              : { kcal: Number(person.kcal), protein: Number(person.protein_g), carbs: Number(person.carbs_g), fat: Number(person.fat_g) },
          estimate: source === 'estimate' ? { text: person.estimate_text, source: estimateSource } : null,
          missing: parseMissing(person.missing),
          confirmedAt: person.confirmed_at,
        }
      })
      .sort(byKey((person) => person.userId)),
  }
}

// --------------------------------------------------------------------------------------------------------------
// Colocación en el día
// --------------------------------------------------------------------------------------------------------------

export type DayRow = { kind: 'meal'; meal: MealType } | { kind: 'extra'; extra: ExtraMeal }

// Por hora y, a igual hora, por id (estable).
export const sortExtraMeals = (extras: readonly ExtraMeal[]): ExtraMeal[] =>
  [...extras].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.id.localeCompare(b.id))

// Delante de qué comida de `meals` (en el orden dado, por hora) se coloca una puntual de las `time`: la primera cuya
// hora es posterior; a la misma hora va detrás de la fija. `meals.length` = al final. `times` es el horario que ya usa
// «Hoy» (el de la persona que mira; sin él, las horas por defecto).
export function slotPosition(time: string, meals: readonly MealType[], date: string, times: MealTimes = DEFAULT_MEAL_TIMES): number {
  const index = meals.findIndex((meal) => mealTimeOf(times, meal, date) > time)
  return index === -1 ? meals.length : index
}

// Las comidas fijas con las puntuales de `date` colocadas por su hora entre ellas.
export function placeExtraMeals(
  meals: readonly MealType[],
  extras: readonly ExtraMeal[],
  date: string,
  times: MealTimes = DEFAULT_MEAL_TIMES,
): DayRow[] {
  const rows: DayRow[] = meals.map((meal) => ({ kind: 'meal', meal }))
  // De la última a la primera, para que los índices de las anteriores no se muevan.
  const ordered = sortExtraMeals(extras.filter((extra) => extra.date === date))
  const before = new Map<number, ExtraMeal[]>()
  for (const extra of ordered) {
    const position = slotPosition(extra.time, meals, date, times)
    before.set(position, [...(before.get(position) ?? []), extra])
  }
  const result: DayRow[] = []
  for (let index = 0; index <= meals.length; index += 1) {
    for (const extra of before.get(index) ?? []) result.push({ kind: 'extra', extra })
    if (index < meals.length) result.push(rows[index])
  }
  return result
}

// --------------------------------------------------------------------------------------------------------------
// Estado y lo comido
// --------------------------------------------------------------------------------------------------------------

export type ExtraStatus = 'pending' | 'confirmed' | 'partial'

export function extraMealStatus(extra: Pick<ExtraMeal, 'people'>): ExtraStatus {
  const done = extra.people.filter((person) => person.confirmedAt !== null).length
  if (done === 0) return 'pending'
  return done === extra.people.length ? 'confirmed' : 'partial'
}

export const isExtraConfirmed = (person: Pick<ExtraMealPerson, 'confirmedAt'>): boolean => person.confirmedAt !== null

// Lo que cuenta de una persona como comido: sus macros guardados, solo si ya está confirmada.
export const extraMealIntake = (person: ExtraMealPerson): Macros | null => (isExtraConfirmed(person) ? person.macros : null)

const sumOrNull = (parts: Macros[]): Macros | null => (parts.length === 0 ? null : parts.reduce(addMacros, ZERO_MACROS))

// Lo ya comido por `userId` en las puntuales de `date`; null si no hay ninguna confirmada con macros.
export function extraIntakeOn(extras: readonly ExtraMeal[] | undefined, date: string, userId: string): Macros | null {
  return sumOrNull(
    (extras ?? []).flatMap((extra) =>
      extra.date !== date ? [] : extra.people.flatMap((person) => {
        const macros = person.userId === userId ? extraMealIntake(person) : null
        return macros ? [macros] : []
      }),
    ),
  )
}

// Todo lo que suman las puntuales de `date` a `userId` en la previsión del día: lo confirmado (real) y lo pendiente
// (con su macro guardado, calculado o escrito). null si no hay nada con macros.
export function extraDayMacros(extras: readonly ExtraMeal[] | undefined, date: string, userId: string): Macros | null {
  return sumOrNull(
    (extras ?? []).flatMap((extra) =>
      extra.date !== date ? [] : extra.people.flatMap((person) => (person.userId === userId && person.macros ? [person.macros] : [])),
    ),
  )
}

// --------------------------------------------------------------------------------------------------------------
// Tamaños «a ojo» y macros de alimentos
// --------------------------------------------------------------------------------------------------------------

export type ExtraSize = 'light' | 'normal' | 'large'
export const EXTRA_SIZES: readonly ExtraSize[] = ['light', 'normal', 'large']
// Parte de las kcal del objetivo diario (PRD: ligera 8 %, normal 15 %, copiosa 30 %).
export const EXTRA_SIZE_SHARE: Record<ExtraSize, number> = { light: 0.08, normal: 0.15, large: 0.3 }
export const EXTRA_SIZE_LABEL: Record<ExtraSize, string> = { light: 'Ligera', normal: 'Normal', large: 'Copiosa' }

const round1 = (value: number): number => Math.round(value * 10) / 10

// kcal y macros de un tamaño: esa parte del objetivo diario, con su mismo reparto de macros. Sin objetivo, no hay tamaños.
export function sizeMacros(target: Macros | null, size: ExtraSize): Macros | null {
  if (!target || !(target.kcal > 0)) return null
  const scaled = scaleMacros(target, EXTRA_SIZE_SHARE[size])
  return { kcal: Math.round(scaled.kcal), protein: round1(scaled.protein), carbs: round1(scaled.carbs), fat: round1(scaled.fat) }
}

// Macros de unas líneas de alimentos (los del alimento son por 100 g). null si falta algún alimento del catálogo o
// no hay líneas; el resultado cabe en lo que admite la base de datos.
export function itemsMacros(items: readonly ExtraItem[], foods: ReadonlyMap<string, Macros>): Macros | null {
  if (items.length === 0) return null
  let total = ZERO_MACROS
  for (const item of items) {
    const food = foods.get(item.foodId)
    if (!food) return null
    total = addMacros(total, macrosOfGrams(food, item.grams))
  }
  const cap = (value: number) => Math.min(EXTRA_GRAMS_MAX, value)
  return { kcal: Math.round(cap(total.kcal)), protein: round1(cap(total.protein)), carbs: round1(cap(total.carbs)), fat: round1(cap(total.fat)) }
}

// --------------------------------------------------------------------------------------------------------------
// Borrador del formulario y validación
// --------------------------------------------------------------------------------------------------------------

export type ExtraItemDraft = { foodId: string; grams: string }
export type ExtraPersonDraft = {
  userId: string
  // El segmentado «Alimentos de casa / Escribir qué comí»: cada persona usa una sola fuente.
  mode: ExtraSource
  items: ExtraItemDraft[]
  estimate: EstimateDraft
  // «A ojo» (sin cifras escritas).
  size: ExtraSize | null
}
export type ExtraMealDraft = {
  // null = nueva.
  id: string | null
  name: string
  date: string
  time: string
  away: boolean
  people: ExtraPersonDraft[]
}

export const emptyPersonDraft = (userId: string, mode: ExtraSource = 'foods'): ExtraPersonDraft => ({
  userId,
  mode,
  items: [],
  estimate: EMPTY_DRAFT,
  size: null,
})

// Lo que se manda a la RPC (ya validado y con los macros calculados).
export type ExtraPersonInput =
  | { userId: string; source: 'foods'; items: ExtraItem[]; macros: Macros | null }
  | { userId: string; source: 'estimate'; estimate: { text: string | null; source: EstimateSource }; macros: Macros | null }
export type ExtraMealInput = {
  id: string | null
  date: string
  time: string
  name: string | null
  away: boolean
  people: ExtraPersonInput[]
}

export type ExtraDraftField = 'name' | 'date' | 'time' | 'people' | 'items' | 'grams' | 'estimate' | 'kcal' | 'macros' | 'size'
// `userId` y `foodId` dicen dónde marcar el error.
export type ExtraDraftError = { field: ExtraDraftField; message: string; userId?: string; foodId?: string }
export type ExtraDraftResult = { ok: true; input: ExtraMealInput } | { ok: false; errors: ExtraDraftError[] }

export type ExtraDraftContext = {
  // Hoy (ISO) con el que se comparan los límites de la fecha: el de Madrid, como el servidor.
  today: string
  // Macros por 100 g de cada alimento de casa.
  foods: ReadonlyMap<string, Macros>
  // Objetivo diario de cada persona (para los tamaños); null/ausente = sin objetivo.
  targets: ReadonlyMap<string, Macros | null>
}

export const EXTRA_ERROR = {
  date: 'Esa fecha no vale. Elige un día entre hace diez años y dentro de un año.',
  time: 'Escribe la hora como 14:30.',
  name: `El nombre no puede pasar de ${EXTRA_NAME_MAX} letras.`,
  noPeople: 'Elige para quién es la comida.',
  awayFoods: 'Fuera de casa solo se puede escribir lo que comiste: no sale nada del stock.',
  mixed: 'No mezcles alimentos y texto en la misma persona. Apúntalo en dos comidas.',
  noItems: 'Añade al menos un alimento.',
  tooManyItems: `Como mucho ${EXTRA_ITEMS_MAX} alimentos.`,
  repeated: 'Ese alimento está dos veces. Suma las cantidades en una sola línea.',
  unknownFood: 'Ese alimento ya no está en el catálogo. Quítalo y elige otro.',
  grams: `Escribe unos gramos entre 0 y ${EXTRA_GRAMS_MAX.toLocaleString('es-ES')}.`,
  textLong: `Lo escrito no puede pasar de ${TEXT_MAX} letras.`,
  kcal: `Escribe unas kcal entre 1 y ${LIMITS.kcal.toLocaleString('es-ES')}.`,
  macro: 'Esa cifra no vale. Revisa las proteínas, los hidratos y la grasa.',
  kcalMissing: 'Escribe las kcal para guardar también los macros.',
  noSizeTarget: 'Sin objetivo no hay tamaños: escribe las kcal.',
  nothing: 'Calcula las kcal, escríbelas o elige un tamaño.',
} as const

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/
const MACRO_FIELDS = ['protein', 'carbs', 'fat'] as const

const parseNumber = (text: string): number | null => {
  const clean = text.trim().replace(',', '.')
  if (clean === '' || !/^\d*\.?\d+$|^\d+\.$/.test(clean)) return null
  return Number(clean)
}

function validateFoods(person: ExtraPersonDraft, away: boolean, foods: ExtraDraftContext['foods']) {
  const errors: ExtraDraftError[] = []
  const { userId } = person
  if (away) errors.push({ field: 'items', message: EXTRA_ERROR.awayFoods, userId })
  if (!isEmptyDraft({ ...person.estimate, panel: false }) || person.size !== null) {
    errors.push({ field: 'estimate', message: EXTRA_ERROR.mixed, userId })
  }
  if (person.items.length === 0) errors.push({ field: 'items', message: EXTRA_ERROR.noItems, userId })
  if (person.items.length > EXTRA_ITEMS_MAX) errors.push({ field: 'items', message: EXTRA_ERROR.tooManyItems, userId })
  const items: ExtraItem[] = []
  const seen = new Set<string>()
  for (const line of person.items) {
    const { foodId } = line
    if (seen.has(foodId)) errors.push({ field: 'items', message: EXTRA_ERROR.repeated, userId, foodId })
    seen.add(foodId)
    if (!foods.has(foodId)) errors.push({ field: 'items', message: EXTRA_ERROR.unknownFood, userId, foodId })
    const grams = parseNumber(line.grams)
    if (grams === null || grams <= 0 || grams > EXTRA_GRAMS_MAX) {
      errors.push({ field: 'grams', message: EXTRA_ERROR.grams, userId, foodId })
    } else {
      items.push({ foodId, grams: Math.round(grams * 100) / 100 })
    }
  }
  return { errors, items }
}

function validateEstimate(person: ExtraPersonDraft, target: Macros | null) {
  const errors: ExtraDraftError[] = []
  const { userId, estimate: draft } = person
  if (person.items.length > 0) errors.push({ field: 'items', message: EXTRA_ERROR.mixed, userId })
  const text = draft.text.trim()
  if (text.length > TEXT_MAX) errors.push({ field: 'estimate', message: EXTRA_ERROR.textLong, userId })
  const typed = [draft.kcal, ...MACRO_FIELDS.map((field) => draft[field])].some((value) => value.trim() !== '')

  if (typed) {
    const kcal = parseNumber(draft.kcal)
    if (draft.kcal.trim() === '') errors.push({ field: 'kcal', message: EXTRA_ERROR.kcalMissing, userId })
    else if (kcal === null || kcal <= 0 || kcal > LIMITS.kcal) errors.push({ field: 'kcal', message: EXTRA_ERROR.kcal, userId })
    for (const field of MACRO_FIELDS) {
      if (draft[field].trim() === '') continue
      const value = parseNumber(draft[field])
      if (value === null || value > LIMITS[field]) errors.push({ field: 'macros', message: EXTRA_ERROR.macro, userId })
    }
    const macros = errors.length === 0 ? draftMacros(draft, null) : null
    return { errors, text: text === '' ? null : text, source: draftSource(draft), macros }
  }
  if (person.size !== null) {
    const macros = sizeMacros(target, person.size)
    if (!macros) errors.push({ field: 'size', message: EXTRA_ERROR.noSizeTarget, userId })
    return { errors, text: text === '' ? null : text, source: 'sizes' as const, macros }
  }
  errors.push({ field: 'estimate', message: EXTRA_ERROR.nothing, userId })
  return { errors, text: null, source: 'manual' as const, macros: null }
}

// Comprueba el borrador del formulario y lo convierte en lo que va a la RPC, o da todos los errores a la vez:
// fecha y hora válidas, nombre ≤ 80, al menos una persona, sin mezclar alimentos y texto en una persona, fuera de casa
// solo con estimación, gramos en (0, 20 000] y kcal y macros en rango.
export function validateExtraDraft(draft: ExtraMealDraft, context: ExtraDraftContext): ExtraDraftResult {
  const errors: ExtraDraftError[] = []
  const name = draft.name.trim()
  if (name.length > EXTRA_NAME_MAX) errors.push({ field: 'name', message: EXTRA_ERROR.name })
  if (!TIME_PATTERN.test(draft.time)) errors.push({ field: 'time', message: EXTRA_ERROR.time })
  const earliest = shiftDate(context.today, -DATE_PAST_DAYS)
  const latest = shiftDate(context.today, DATE_FUTURE_DAYS)
  if (!isValidISODate(draft.date) || draft.date < earliest || draft.date > latest) errors.push({ field: 'date', message: EXTRA_ERROR.date })
  if (draft.people.length === 0 || draft.people.length > EXTRA_PEOPLE_MAX) {
    errors.push({ field: 'people', message: EXTRA_ERROR.noPeople })
  }

  const people: ExtraPersonInput[] = []
  const users = new Set<string>()
  for (const person of draft.people) {
    if (users.has(person.userId)) {
      errors.push({ field: 'people', message: EXTRA_ERROR.noPeople, userId: person.userId })
      continue
    }
    users.add(person.userId)
    if (person.mode === 'foods') {
      const result = validateFoods(person, draft.away, context.foods)
      errors.push(...result.errors)
      people.push({ userId: person.userId, source: 'foods', items: result.items, macros: itemsMacros(result.items, context.foods) })
    } else {
      const result = validateEstimate(person, context.targets.get(person.userId) ?? null)
      errors.push(...result.errors)
      people.push({
        userId: person.userId,
        source: 'estimate',
        estimate: { text: result.text, source: result.source },
        macros: result.macros,
      })
    }
  }
  if (errors.length > 0) return { ok: false, errors }
  const sorted = [...people].sort(byKey((person) => person.userId))
  return {
    ok: true,
    input: { id: draft.id, date: draft.date, time: draft.time, name: name === '' ? null : name, away: draft.away, people: sorted },
  }
}

function shiftDate(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

// Para editar una puntual pendiente: su borrador con lo guardado.
export function draftFromExtra(extra: ExtraMeal): ExtraMealDraft {
  return {
    id: extra.id,
    name: extra.name ?? '',
    date: extra.date,
    time: extra.time,
    away: extra.away,
    people: extra.people.map((person): ExtraPersonDraft => {
      if (person.source === 'foods') {
        return { ...emptyPersonDraft(person.userId, 'foods'), items: person.items.map((item) => ({ foodId: item.foodId, grams: String(item.grams) })) }
      }
      const { macros, estimate } = person
      const text = estimate?.text ?? ''
      if (!estimate || estimate.source === 'sizes' || !macros) return { ...emptyPersonDraft(person.userId, 'estimate'), estimate: { ...EMPTY_DRAFT, text } }
      return {
        ...emptyPersonDraft(person.userId, 'estimate'),
        estimate: {
          text,
          kcal: String(macros.kcal),
          protein: String(macros.protein),
          carbs: String(macros.carbs),
          fat: String(macros.fat),
          // Igual que en mealEstimateDraft: al editarla en la app pasa a «a mano» (el borrador no produce `agente`).
          source: estimate.source === 'agente' ? 'manual' : estimate.source,
          panel: false,
        },
      }
    }),
  }
}

// --------------------------------------------------------------------------------------------------------------
// Avisos por fecha
// --------------------------------------------------------------------------------------------------------------

export type ExtraDateKind = 'past' | 'today' | 'future'
export const extraDateKind = (date: string, today: string): ExtraDateKind => (date < today ? 'past' : date > today ? 'future' : 'today')

// El aviso del formulario según la fecha y de dónde sale lo de cada persona. Hoy no lleva aviso: queda pendiente.
export function extraDateNotice(date: string, today: string, sources: readonly ExtraSource[]): string | null {
  if (sources.length === 0) return null
  const hasFoods = sources.includes('foods')
  const hasEstimate = sources.includes('estimate')
  const kind = extraDateKind(date, today)
  if (kind === 'past') {
    if (hasFoods && hasEstimate) return 'Es de un día pasado: se guarda como hecha. Lo de alimentos sale del stock ahora; lo estimado no.'
    return hasFoods
      ? 'Es de un día pasado: se guarda como hecha y sale del stock ahora.'
      : 'Es de un día pasado: se guarda como hecha y no sale nada del stock.'
  }
  if (kind === 'future') {
    return hasFoods ? 'Se apunta ese día y lo de casa entra en la lista de la compra.' : 'Se apunta ese día.'
  }
  return null
}
