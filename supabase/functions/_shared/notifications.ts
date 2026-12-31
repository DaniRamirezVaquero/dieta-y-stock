// Lógica pura de los avisos push que comparten la Edge Function y los tests (sin Deno, jsr: ni npm:).
// Los nombres de comida y de sitio se repiten aquí a propósito: la función no puede importar de src/.

export type MealKey = 'breakfast' | 'mid_morning' | 'lunch' | 'snack' | 'dinner'
export type LocationKey = 'pantry' | 'fridge' | 'freezer'

// Tal como los devuelve public.claim_due_notifications.
export type NotificationItem =
  // `grams`, `pack_grams` y `pack_name` pueden faltar o ser null (la función puede desplegarse antes que la migración,
  // o no haberse subido los gramos de la comida): entonces el aviso sale sin cantidad.
  | {
      type: 'food'
      name: string
      quantity: number
      meal: MealKey
      grams?: number | null
      pack_grams?: number | null
      pack_name?: string | null
      // Fase 34 A: corte del alimento en cada plato de ese día («en filetes»), con los gramos y la comida. Puede faltar
      // si la función se despliega antes que la migración.
      cuts?: Array<{ prep: string; grams?: number | null; meal: MealKey }>
      // Fase 54: paquetes numerados del congelador etiquetados para ese día, por número. Puede faltar si la función
      // se despliega antes que la migración.
      packs?: Array<{ no: number; grams: number; meal: MealKey; cut?: string | null }>
      // Fase 54: fracción útil al descongelar (0,72 = de 500 g congelados salen 360 g); null o ausente = pesa igual.
      thaw_yield?: number | null
    }
  | { type: 'dish'; name: string; quantity: number; meal: MealKey }
  // Solo los alimentos con «Abierto dura» (open_days): el resto de abiertos no avisa.
  // `open_days` puede faltar si la función se despliega antes que la migración: entonces no hay fecha límite.
  | { type: 'opened'; name: string; location: LocationKey; opened_on: string; open_days?: number }
  // `thawed_on`: la ración salió del congelador.
  | { type: 'prepared'; name: string; servings: number; location: LocationKey; thawed_on?: string | null }
  // Descongelado y sin gastar; `opened_on` si además está abierto.
  | {
      type: 'thawed'
      name: string
      location: LocationKey
      thawed_on: string
      opened_on?: string | null
      open_days?: number | null
    }
  | { type: 'auto_confirmed'; meal: MealKey; kcal: number | null }
  | { type: 'shake'; meal: MealKey; logged: boolean }
  // «Saca X de la nevera» (issue 73): lo descongelado que se usa en la comida de dentro de una hora.
  | { type: 'thaw_out'; name: string; meal: MealKey; cut?: string | null }
  // «Falta para mañana»: `need_grams` es null si la comida no subió gramos.
  | {
      type: 'missing'
      name: string
      meal: MealKey
      mode: 'weighed' | 'by_pack' | 'presence'
      have_grams: number
      need_grams: number | null
    }

// Web Push (endpoint https + claves) o token de FCM (en endpoint, sin claves). Ver private.push_targets.
export type PushSubscriptionRow =
  | { id: string; channel: 'web'; endpoint: string; p256dh: string; auth: string }
  // `native_ui`: el APK pinta el aviso él mismo (botones y fijado). Sin él, FCM lleva el `notification` clásico.
  | { id: string; channel: 'fcm'; endpoint: string; p256dh: null; auth: null; native_ui?: boolean }

export type DueNotification = {
  log_id: number
  user_id: string
  kind: 'thaw' | 'cooking' | 'missing' | 'missing_today' | 'missing_meal' | 'auto_confirmed' | 'shake' | 'shake_late' | 'weigh' | 'thaw_out' | 'thaw_clear' | 'progress_review'
  meal_date: string
  meal: MealKey | null
  // Fecha local de quien recibe el aviso (para «abierto hace N días»).
  today: string
  // La comida tiene algún plato (receta). Ausente si la función se desplegó antes que la migración.
  has_recipe?: boolean
  household_id?: string
  // Cuándo deja de tener sentido el aviso (la comida para la que era), ISO.
  expires_at?: string | null
  // shake: hay dosis subida, así que «Tomado» puede registrarlo.
  can_take?: boolean
  // thaw: puesta al día del aviso fijado (issue 360); sustituye al anterior sin sonar.
  silent?: boolean
  items: NotificationItem[]
  subscriptions: PushSubscriptionRow[]
}

// Canales de notificación de Android (ids = ANDROID_CHANNEL_IDS en fcm.ts y CHANNELS en src/platform/push.ts).
export type PushChannel = 'avisos' | 'descongelar' | 'descongelar_cambios' | 'cocina' | 'compra' | 'batido'
// `open` abre la ruta del aviso; `dismiss` solo lo retira, sin escribir nada.
export type PushAction = { action: 'open' | 'dismiss'; title: string; url?: string }

// Datos del aviso, iguales para todos los canales: cada uno decide cómo pintarlos. `lines` es el contenido (un
// alimento por línea, con su dato) y `body` es `lines` unidas. `channel` y `color` solo los usa FCM (APK);
// `icon`, `badge`, `actions` y `requireInteraction` solo la PWA.
export type PushPayload = {
  kind: DueNotification['kind']
  title: string
  lines: string[]
  body: string
  url: string
  tag: string
  channel: PushChannel
  color: string
  icon: string
  badge: string
  actions?: PushAction[]
  requireInteraction?: boolean
  // La web lo sustituye sin sonar (public/push-handler.js).
  silent?: boolean
}

// Color de acento por canal (#RRGGBB, lo exige FCM).
export const CHANNEL_COLOR: Record<PushChannel, string> = {
  avisos: '#2F7D4F',
  descongelar: '#3A86C8',
  descongelar_cambios: '#3A86C8',
  cocina: '#E07B39',
  compra: '#2F7D4F',
  batido: '#8B5CF6',
}

const BUY_ACTIONS: PushAction[] = [{ action: 'open', title: 'Ver la compra' }]
const AUTO_ACTIONS: PushAction[] = [
  { action: 'dismiss', title: 'Está bien' },
  { action: 'open', title: 'Revisar' },
]

// Icono (color) y distintivo (silueta) de cada tipo, en public/notifications/ (scripts/generate-notification-icons.mjs).
export const KIND_ICON: Record<DueNotification['kind'], string> = {
  thaw: 'thaw',
  cooking: 'cooking',
  missing: 'missing',
  missing_today: 'missing',
  missing_meal: 'missing',
  auto_confirmed: 'auto',
  shake: 'shake',
  shake_late: 'shake',
  weigh: 'weigh',
  thaw_out: 'thaw',
  thaw_clear: 'thaw',
  progress_review: 'progress',
}

// No es un límite de contenido sino de transporte: un mensaje de Web Push o de FCM admite ~4 KB en total y el cuerpo
// va dos veces (`body` y `lines`). Solo si se pasa se quitan líneas enteras con «… y N más».
export const MAX_BODY_BYTES = 1500
export const THAW_TTL_S = 4 * 60 * 60
export const COOKING_TTL_S = 30 * 60
export const MISSING_MEAL_TTL_S = 60 * 60
export const SHAKE_TTL_S = 60 * 60
export const WEIGH_TTL_S = 2 * 60 * 60
export const THAW_OUT_TTL_S = 60 * 60
const MS_PER_DAY = 86_400_000
// Lo que sale del congelador se gasta en 2 días (mismo número que THAWED_DAYS de src/lib/stockView.ts).
const THAWED_DAYS = 2

const MEAL_WITH_ARTICLE: Record<MealKey, string> = {
  breakfast: 'el desayuno',
  mid_morning: 'la media mañana',
  lunch: 'el almuerzo',
  snack: 'la merienda',
  dinner: 'la cena',
}
const MEAL_SHORT: Record<MealKey, string> = {
  breakfast: 'desayuno',
  mid_morning: 'media mañana',
  lunch: 'almuerzo',
  snack: 'merienda',
  dinner: 'cena',
}
const LOCATION_IN: Record<LocationKey, string> = {
  pantry: 'en la despensa',
  fridge: 'en la nevera',
  freezer: 'en el congelador',
}

export const ttlFor = (kind: DueNotification['kind']): number =>
  kind === 'cooking'
    ? COOKING_TTL_S
    : kind === 'missing_meal'
      ? MISSING_MEAL_TTL_S
      : kind === 'shake' || kind === 'shake_late'
        ? SHAKE_TTL_S
        : kind === 'weigh'
          ? WEIGH_TTL_S
          : kind === 'thaw_out'
            ? THAW_OUT_TTL_S
            : THAW_TTL_S

// 404 y 410: el servicio push dice que la suscripción ya no existe.
export const isGoneStatus = (status: number): boolean => status === 404 || status === 410

// Comparación de longitud constante; un secreto esperado vacío nunca vale.
export function isValidCronSecret(given: string | null, expected: string): boolean {
  if (given === null || expected === '') return false
  const encoder = new TextEncoder()
  const a = encoder.encode(given)
  const b = encoder.encode(expected)
  let diff = a.length ^ b.length
  const length = Math.max(a.length, b.length)
  for (let i = 0; i < length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0)
  return diff === 0
}

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1)
const upperFirst = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

const servingsText = (servings: number): string =>
  `${Number.isInteger(servings) ? servings : servings.toFixed(1).replace('.', ',')} rac.`

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / MS_PER_DAY)
}

function sinceText(openedOn: string, today: string): string {
  const days = Math.max(0, daysBetween(openedOn, today))
  if (days === 0) return 'hoy'
  if (days === 1) return 'ayer'
  return `hace ${days} días`
}

const WEEKDAY = new Intl.DateTimeFormat('es-ES', { weekday: 'long', timeZone: 'UTC' })
const SHORT_DAY = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' })

const addDays = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * MS_PER_DAY).toISOString().slice(0, 10)

// El último día dicho como en la app: «gástalo antes del viernes».
function deadlineText(deadline: string, today: string): string {
  const days = daysBetween(today, deadline)
  if (days < 0) return 'ya pasó su fecha'
  if (days === 0) return 'gástalo hoy'
  if (days === 1) return 'gástalo mañana'
  const date = new Date(`${deadline}T00:00:00Z`)
  if (days < 7) return `gástalo antes del ${WEEKDAY.format(date)}`
  return `gástalo antes del ${SHORT_DAY.format(date).replace(/\./g, '')}`
}

// Lo que se dice de algo descongelado, como `spoilState` y `startedText` de la app: si además está abierto, manda la
// fecha que antes llegue (lo abierto antes vuelve a contar desde que se descongela).
function thawedParts(thawedOn: string, today: string, openedOn?: string | null, openDays?: number | null): string[] {
  let deadline = addDays(thawedOn, THAWED_DAYS)
  if (openedOn && typeof openDays === 'number') {
    const opened = addDays(openedOn > thawedOn ? openedOn : thawedOn, openDays)
    if (opened < deadline) deadline = opened
  }
  const thawed = `descongelado ${sinceText(thawedOn, today)}`
  return [openedOn ? `${thawed} y abierto ${sinceText(openedOn, today)}` : thawed, deadlineText(deadline, today)]
}

const bullets = (parts: string[]): string[] => parts.map((part) => `• ${part}`)

// La lista a la que lleva el aviso de falta: la semana del día en que falta (`meal_date`; un domingo, mañana ya es
// la semana siguiente) y alcance «dieta», para que lo pedido se vea sea cual sea el alcance recordado en
// «Compra». Misma regla que `missingListPath` (src/lib/missingShopping.ts); aquí se repite porque la función no
// puede importar de src/.
function missingListUrl(mealDate: string): string {
  const date = new Date(Date.parse(`${mealDate}T00:00:00Z`))
  const monday = new Date(date.getTime() - ((date.getUTCDay() + 6) % 7) * MS_PER_DAY)
  return `/compra?semana=${monday.toISOString().slice(0, 10)}&alcance=dieta`
}

const byteLength = (text: string): number => new TextEncoder().encode(text).length

function fitLines(lines: string[]): string[] {
  if (byteLength(lines.join('\n')) <= MAX_BODY_BYTES) return lines
  const kept: string[] = []
  let size = 0
  for (const line of lines) {
    // Reserva sitio para «\n… y 999 más».
    if (size + byteLength(line) + 1 > MAX_BODY_BYTES - 20) break
    kept.push(line)
    size += byteLength(line) + 1
  }
  const dropped = lines.slice(kept.length).filter((line) => line.startsWith('• ')).length || lines.length - kept.length
  return [...kept, `… y ${dropped} más`]
}

// Copia pequeña de pluralizeName (src/lib/text.ts): la función no puede importar de src/.
function pluralizeName(name: string): string {
  if (/[sx]$/i.test(name) || /\d$/.test(name)) return name
  if (/ión$/i.test(name)) return name.replace(/ión$/i, 'iones')
  return /[aeiouáéíóúck]$/i.test(name) ? `${name}s` : `${name}es`
}

const isPositive = (value: number | null | undefined): value is number => typeof value === 'number' && value > 0

// «1 paquete de 360 g», «1 paquete + 90 g» (paquetes enteros y parte de otro) o «300 g»; null si no se conoce la cantidad.
function foodAmount(item: Extract<NotificationItem, { type: 'food' }>): string | null {
  if (!isPositive(item.grams)) return null
  const packGrams = item.pack_grams
  if (!isPositive(packGrams) || !item.pack_name) return `${Math.round(item.grams)} g`
  const count = Math.floor((item.grams + 0.5) / packGrams)
  if (count === 0) return `${Math.round(item.grams)} g`
  const name = item.pack_name.toLowerCase()
  const label = `${count} ${count === 1 ? name : pluralizeName(name)}`
  const rest = item.grams - count * packGrams
  return rest > 0.5 ? `${label} + ${Math.round(rest)} g` : `${label} de ${Math.round(packGrams)} g`
}

// Gramos que pesan aún congelados para obtener esos gramos útiles (el stock y el plan van en peso útil);
// null si el alimento pesa igual. Misma cuenta que frozenFromUseful (src/lib/thawYield.ts).
function frozenGrams(item: Extract<NotificationItem, { type: 'food' }>, useful: number | null | undefined): number | null {
  const ratio = item.thaw_yield
  if (!isPositive(useful) || !isPositive(ratio) || ratio >= 1) return null
  return Math.round(useful / ratio)
}

const frozenText = (item: Extract<NotificationItem, { type: 'food' }>, useful: number | null | undefined): string => {
  const frozen = frozenGrams(item, useful)
  return frozen === null ? '' : `${frozen} g congelados, `
}

function thawLines(items: NotificationItem[]): string[] {
  const parts = items.flatMap((item) => {
    if (item.type === 'food' && item.packs && item.packs.length > 0) {
      // Paquetes numerados de ese día (fase 54): se nombran por su número, como en el aviso de la app, con los
      // gramos congelados a sacar; el corte solo si todos comparten el mismo.
      const packs = [...item.packs].sort((a, b) => a.no - b.no)
      const label = packs.length === 1 ? `paquete nº ${packs[0].no}` : `paquetes nº ${packs.map((pack) => pack.no).join(' y ')}`
      const cuts = [...new Set(packs.map((pack) => pack.cut).filter(Boolean))]
      const cut = cuts.length === 1 ? `${cuts[0]}, ` : ''
      const useful = packs.reduce((sum, pack) => sum + pack.grams, 0)
      const frozen = frozenGrams(item, useful)
      const amount = frozen === null ? `${Math.round(useful)} g, ` : `${frozen} g congelados, `
      return [`${lowerFirst(item.name)} (${cut}${label}, ${amount}${MEAL_SHORT[packs[0].meal]})`]
    }
    if (item.type === 'food' && item.cuts && item.cuts.length > 0) {
      // Una línea por corte y comida, con sus gramos, sin sumarlos en un total mudo.
      return item.cuts.map((cut) => {
        const grams = isPositive(cut.grams) ? `${Math.round(cut.grams)} g, ` : ''
        return `${lowerFirst(item.name)} (${cut.prep}, ${grams}${frozenText(item, cut.grams)}${MEAL_SHORT[cut.meal]})`
      })
    }
    if (item.type === 'food') {
      const amount = foodAmount(item)
      return [`${lowerFirst(item.name)} (${amount ? `${amount}, ` : ''}${frozenText(item, item.grams)}${MEAL_SHORT[item.meal]})`]
    }
    if (item.type === 'dish') return [`${lowerFirst(item.name)}, ${servingsText(item.quantity)} (${MEAL_SHORT[item.meal]})`]
    return []
  })
  return ['Pasa a la nevera:', ...bullets(parts)]
}

const deadlinePart = (item: Extract<NotificationItem, { type: 'opened' }>, today: string): string[] =>
  typeof item.open_days === 'number' ? [deadlineText(addDays(item.opened_on, item.open_days), today)] : []

function cookingLines(items: NotificationItem[], today: string): string[] {
  const opened = items.flatMap((item) =>
    item.type === 'opened'
      ? [
          [
            lowerFirst(item.name),
            ` (${[LOCATION_IN[item.location], sinceText(item.opened_on, today), ...deadlinePart(item, today)].join(', ')})`,
          ].join(''),
        ]
      : [],
  )
  const thawed = items.flatMap((item) =>
    item.type === 'thawed'
      ? [
          `${lowerFirst(item.name)} (${[LOCATION_IN[item.location], ...thawedParts(item.thawed_on, today, item.opened_on, item.open_days)].join(', ')})`,
        ]
      : [],
  )
  const prepared = items.flatMap((item) => {
    if (item.type !== 'prepared') return []
    const state = [LOCATION_IN[item.location], ...(item.thawed_on ? thawedParts(item.thawed_on, today) : [])]
    return [`${lowerFirst(item.name)}, ${servingsText(item.servings)} (${state.join(', ')})`]
  })
  const lines: string[] = []
  if (thawed.length > 0) lines.push('Descongelado:', ...bullets(thawed))
  if (opened.length > 0) lines.push('Abierto:', ...bullets(opened))
  if (prepared.length > 0) lines.push('Preparado:', ...bullets(prepared))
  return lines
}

function missingParts(items: NotificationItem[]): string[] {
  return items.flatMap((item) => {
    if (item.type !== 'missing') return []
    const name = lowerFirst(item.name)
    const have = Math.round(item.have_grams)
    if (item.mode !== 'weighed' || have === 0) return [`no hay ${name}`]
    if (item.need_grams === null) return [`falta ${name}`]
    return [`falta ${name} (hay ${have} g de ${Math.round(item.need_grams)} g)`]
  })
}

type Content = Pick<PushPayload, 'title' | 'lines' | 'url' | 'tag' | 'channel' | 'actions' | 'requireInteraction' | 'silent'>

function contentFor(due: DueNotification): Content {
  if (due.kind === 'thaw') {
    return {
      title: 'Descongela esta noche',
      lines: thawLines(due.items),
      url: '/pendientes',
      tag: `thaw-${due.meal_date}`,
      // En Android el sonido lo decide el canal: los cambios van por uno sin sonido.
      channel: due.silent ? 'descongelar_cambios' : 'descongelar',
      ...(due.silent ? { silent: true } : {}),
      requireInteraction: true,
      // Abre la app, que pasa a la nevera lo que pide el aviso con la misma lógica que «Pendientes».
      actions: [{ action: 'open', title: 'Ya lo saqué', url: `/pendientes?sacado=${due.meal_date}` }],
    }
  }
  if (due.kind === 'thaw_out') {
    const meal = due.meal ?? 'lunch'
    const names = due.items.flatMap((item) =>
      item.type === 'thaw_out' ? [`${lowerFirst(item.name)}${item.cut ? ` (${item.cut})` : ''}`] : [],
    )
    return {
      title: 'Saca de la nevera',
      lines: [`Para ${MEAL_WITH_ARTICLE[meal]} de dentro de 1 h:`, ...bullets(names)],
      url: `/comida/${due.meal_date}/${meal}?para=${due.user_id}`,
      tag: `thaw-out-${due.meal_date}-${meal}`,
      channel: 'cocina',
    }
  }
  // Solo lleva el tag del aviso fijado: el APK lo retira sin enseñar nada.
  if (due.kind === 'thaw_clear') {
    return { title: '', lines: [], url: '/pendientes', tag: `thaw-${due.meal_date}`, channel: 'descongelar' }
  }
  if (due.kind === 'missing') {
    return {
      title: 'Falta para mañana',
      lines: ['Para mañana:', ...bullets(missingParts(due.items))],
      url: missingListUrl(due.meal_date),
      tag: `missing-${due.meal_date}`,
      channel: 'compra',
      actions: BUY_ACTIONS,
    }
  }
  if (due.kind === 'missing_today') {
    const parts = missingParts(due.items)
    return {
      title: 'Falta para hoy',
      lines: ['Para hoy:', ...bullets(parts)],
      url: missingListUrl(due.meal_date),
      tag: `missing-today-${due.meal_date}`,
      channel: 'compra',
      actions: BUY_ACTIONS,
    }
  }
  if (due.kind === 'missing_meal') {
    const meal = due.meal ?? 'lunch'
    const parts = missingParts(due.items)
    return {
      title: upperFirst(`${MEAL_SHORT[meal]} en 1 h`),
      lines: bullets(parts.map(upperFirst)),
      url: missingListUrl(due.meal_date),
      tag: `missing-meal-${due.meal_date}-${meal}`,
      channel: 'compra',
      actions: BUY_ACTIONS,
    }
  }
  // Fase 43 D: recordatorio de pesarse. La url debe coincidir con `weighPath` (src/routes/paths.ts).
  if (due.kind === 'weigh') {
    return {
      title: 'Toca pesarte',
      lines: ['Apunta tu peso de hoy: la tendencia sigue al día.'],
      url: `/mas/progreso?persona=${due.user_id}&pesar=1`,
      tag: `weigh-${due.meal_date}`,
      channel: 'avisos',
    }
  }
  // Solo llega si hay un cambio de objetivo propuesto; se decide en la app. La url es `progressBalancePath`.
  if (due.kind === 'progress_review') {
    return {
      title: 'Revisión de progreso lista',
      lines: ['Hay un cambio de objetivo propuesto. Míralo y decide en la app.'],
      url: '/mas/progreso/como-ha-ido',
      tag: `progress-review-${due.meal_date}`,
      channel: 'avisos',
    }
  }
  const meal = due.meal ?? 'lunch'
  if (due.kind === 'auto_confirmed') {
    const titles: Record<MealKey, string> = {
      breakfast: 'Desayuno apuntado solo',
      mid_morning: 'Media mañana apuntada sola',
      lunch: 'Almuerzo apuntado solo',
      snack: 'Merienda apuntada sola',
      dinner: 'Cena apuntada sola',
    }
    const item = due.items.find((candidate): candidate is Extract<NotificationItem, { type: 'auto_confirmed' }> => candidate.type === 'auto_confirmed')
    return {
      title: titles[meal],
      lines: [
        item?.kcal === null || item?.kcal === undefined
          ? 'Lo del plan. Tócalo si fue distinto.'
          : `Lo del plan · ${Math.round(item.kcal)} kcal. Tócalo si fue distinto.`,
      ],
      url: `/comida/${due.meal_date}/${meal}?para=${due.user_id}&editar=1`,
      tag: `auto-${due.meal_date}-${meal}`,
      channel: 'avisos',
      actions: AUTO_ACTIONS,
    }
  }
  if (due.kind === 'shake' || due.kind === 'shake_late') {
    const item = due.items.find((candidate): candidate is Extract<NotificationItem, { type: 'shake' }> => candidate.type === 'shake')
    const shakeMeal: Record<MealKey, string> = {
      breakfast: 'el del desayuno',
      mid_morning: 'el de la media mañana',
      lunch: 'el del almuerzo',
      snack: 'el de la merienda',
      dinner: 'el de la cena',
    }
    const body = due.kind === 'shake'
      ? `Es ${shakeMeal[meal]}. Márcalo al tomarlo.`
      : `${upperFirst(shakeMeal[meal])} sigue sin marcar.`
    const url = `/comida/${due.meal_date}/${meal}?para=${due.user_id}&batido=1${item?.logged ? '&editar=1' : ''}`
    return {
      title: due.kind === 'shake' ? 'Toca el batido' : '¿Te tomaste el batido?',
      lines: [body],
      url,
      tag: `shake-${due.meal_date}`,
      channel: 'batido',
    }
  }
  // Con receta, a la ficha de cocina; sin ella (merienda de alimentos sueltos…) o sin el dato, al detalle de la comida.
  const recipe = due.has_recipe === true
  return {
    title: recipe ? upperFirst(`antes de cocinar ${MEAL_WITH_ARTICLE[meal]}`) : upperFirst(`antes de ${MEAL_WITH_ARTICLE[meal]}`),
    lines: cookingLines(due.items, due.today),
    url: recipe ? `/ficha/${due.meal_date}/${meal}` : `/comida/${due.meal_date}/${meal}?para=${due.user_id}`,
    tag: `cooking-${due.meal_date}-${meal}`,
    channel: 'cocina',
  }
}

export function buildPayload(due: DueNotification): PushPayload {
  const content = contentFor(due)
  const lines = fitLines(content.lines)
  return {
    kind: due.kind,
    ...content,
    lines,
    body: lines.join('\n'),
    color: CHANNEL_COLOR[content.channel],
    icon: `/notifications/${KIND_ICON[due.kind]}.png`,
    badge: `/notifications/${KIND_ICON[due.kind]}-badge.png`,
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Bucle de envío. El envío y el registro se inyectan para poder probarlo sin Deno ni red.

export const SEND_TIMEOUT_MS = 10_000

export type SendOutcome = { ok: boolean; gone: boolean }
export type Sender = (due: DueNotification, subscription: PushSubscriptionRow) => Promise<SendOutcome>
export type DeliveryResult = { log_id: number; sent: number; failed: number; gone: string[] }
// Devuelve un código de error (sin datos personales) o null si fue bien; también puede lanzar.
export type Recorder = (result: DeliveryResult) => Promise<string | null>
export type DeliverOptions = {
  timeoutMs?: number
  // Solo pasos y códigos: nunca endpoints, claves ni textos.
  onError?: (step: 'send' | 'record', reason: string) => void
}

const FAILED: SendOutcome = { ok: false, gone: false }

// Un envío que se cuelga o lanza cuenta como fallido, y no impide los demás avisos.
async function safeSend(
  send: Sender,
  due: DueNotification,
  subscription: PushSubscriptionRow,
  timeoutMs: number,
  onError: NonNullable<DeliverOptions['onError']>,
): Promise<SendOutcome> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), timeoutMs)
  })
  try {
    const outcome = await Promise.race([send(due, subscription), timeout])
    if (outcome === 'timeout') {
      onError('send', 'timeout')
      return FAILED
    }
    return outcome
  } catch {
    onError('send', 'threw')
    return FAILED
  } finally {
    clearTimeout(timer)
  }
}

type Attempt = { subscription: PushSubscriptionRow; outcome: SendOutcome }

// «El APK manda» con respaldo: primero las suscripciones `fcm` (todas a la vez). Si alguna sale bien, las `web` no se
// usan (así no hay avisos duplicados). Si ninguna sale bien (fallan, caducan o FCM no está configurado), se envía a las
// `web`. Sin `fcm`, se envía a todas las `web`. Devuelve solo los intentos hechos.
export async function deliverToPerson(
  notification: DueNotification,
  send: Sender,
  timeoutMs: number,
  onError: NonNullable<DeliverOptions['onError']>,
): Promise<Attempt[]> {
  const attemptAll = (subscriptions: PushSubscriptionRow[]): Promise<Attempt[]> =>
    Promise.all(
      subscriptions.map(async (subscription) => ({
        subscription,
        outcome: await safeSend(send, notification, subscription, timeoutMs, onError),
      })),
    )
  const native = notification.subscriptions.filter((subscription) => subscription.channel === 'fcm')
  const web = notification.subscriptions.filter((subscription) => subscription.channel === 'web')
  if (native.length === 0) return attemptAll(web)
  const nativeAttempts = await attemptAll(native)
  if (nativeAttempts.some((attempt) => attempt.outcome.ok)) return nativeAttempts
  return [...nativeAttempts, ...(await attemptAll(web))]
}

export async function deliverAll(
  due: DueNotification[],
  send: Sender,
  record: Recorder,
  options: DeliverOptions = {},
): Promise<{ sent: number; failed: number }> {
  const timeoutMs = options.timeoutMs ?? SEND_TIMEOUT_MS
  const onError = options.onError ?? (() => {})
  let sent = 0
  let failed = 0
  for (const notification of due) {
    const attempts = await deliverToPerson(notification, send, timeoutMs, onError)
    const okCount = attempts.filter((attempt) => attempt.outcome.ok).length
    const failedCount = attempts.length - okCount
    const gone = attempts.filter((attempt) => attempt.outcome.gone).map((attempt) => attempt.subscription.id)
    sent += okCount
    failed += failedCount
    try {
      const reason = await record({ log_id: notification.log_id, sent: okCount, failed: failedCount, gone })
      if (reason) onError('record', reason)
    } catch {
      onError('record', 'threw')
    }
  }
  return { sent, failed }
}

// ---------------------------------------------------------------------------------------------------------------
// Reparto por canal. Un canal sin configurar es `null`: sus envíos fallan sin borrar nada (así el respaldo web sigue).

export type ChannelSenders = {
  web: ((due: DueNotification, subscription: Extract<PushSubscriptionRow, { channel: 'web' }>) => Promise<SendOutcome>) | null
  fcm: ((due: DueNotification, subscription: Extract<PushSubscriptionRow, { channel: 'fcm' }>) => Promise<SendOutcome>) | null
}

export function routeSend(senders: ChannelSenders): Sender {
  return async (due, subscription) => {
    if (subscription.channel === 'fcm') return senders.fcm ? senders.fcm(due, subscription) : FAILED
    return senders.web ? senders.web(due, subscription) : FAILED
  }
}

// Sin ningún canal configurado no se reclama nada (503): así no se gastan los avisos.
export const hasAnyChannel = (senders: Pick<ChannelSenders, 'web' | 'fcm'>): boolean =>
  senders.web !== null || senders.fcm !== null
