// Caché de lecturas de Supabase entre pantallas (issue 209). Vive en el `fetch` del cliente del navegador (`supabase.ts`):
// el MCP y el lector tienen su propio cliente y nunca pasan por aquí. Solo en memoria: se pierde al cerrar la app.
//
// - Dos lecturas iguales a la vez son una sola petición.
// - Lo ya leído se devuelve al momento; pasado su plazo se actualiza por detrás y, si cambia, se avisa (`onDataChanged`).
// - Al guardar, lo que esa escritura puede tocar deja de valer: la siguiente lectura espera a la red.
import { forgetScreens } from './screenMemory'

type Group = 'live' | 'people' | 'catalog' | 'reference'

const SECOND = 1000
const MINUTE = 60 * SECOND
// Dentro de este margen lo leído vale como recién leído, también para lo que exige datos frescos.
export const FRESH_MS = 10 * SECOND
// Más viejo que esto no se enseña ni un momento.
export const MAX_AGE_MS = 30 * MINUTE
const MAX_ENTRIES = 300

const STALE_MS: Record<Group, number> = { live: FRESH_MS, people: 5 * MINUTE, catalog: 5 * MINUTE, reference: 24 * 60 * MINUTE }
const maxAge = (group: Group) => Math.max(MAX_AGE_MS, STALE_MS[group])

// Solo se guarda lo que está aquí; cualquier otra tabla va siempre a la red.
const READS: Record<Group, string[]> = {
  live: [
    'plan_choices', 'plan_person_choices', 'plan_away', 'plan_away_rules', 'plan_away_skips', 'cooking_batch_meals',
    'meal_confirmations', 'meal_additions', 'extra_meals', 'day_compensations', 'rpc/lightened_meals',
    'stock_levels', 'stock_items', 'food_presence', 'shopping_extras', 'shopping_skips',
  ],
  people: [
    'household_members', 'households', 'person_profiles', 'body_measurements', 'daily_activity', 'target_periods',
    'meal_times', 'day_cutoffs', 'progress_reviews', 'food_exclusions',
  ],
  catalog: ['foods', 'dishes', 'diets', 'own_options', 'food_swaps', 'food_products'],
  reference: ['mercadona_categories'],
}

// Escrituras que no cambian el catálogo (comprobado en sus migraciones) o que no cambian nada de lo guardado. Las que no
// estén aquí lo invalidan todo: olvidarse de una cuesta una recarga, nunca un dato viejo.
const WRITES: Partial<Record<Group | 'none', string[]>> = {
  live: [
    'rpc/confirm_meal', 'rpc/replace_meal_confirmation', 'rpc/undo_meal_confirmation', 'rpc/resolve_meals',
    'rpc/confirm_extra_meal', 'rpc/save_extra_meal', 'rpc/undo_extra_meal', 'rpc/delete_extra_meal',
    'rpc/add_stock', 'rpc/undo_purchase', 'rpc/move_stock', 'rpc/move_stock_part', 'rpc/move_stock_refrozen', 'rpc/clear_stock_thawed',
    'rpc/keep_stock_scraps',
    'rpc/open_stock', 'rpc/close_stock', 'rpc/set_stock_opened_on', 'rpc/set_stock_quantity', 'rpc/use_food_stock', 'rpc/use_stock_item', 'rpc/remove_stock', 'rpc/undo_remove_stock', 'rpc/set_food_presence',
    'rpc/set_household_quantity', 'rpc/save_plan', 'rpc/set_plan_away', 'rpc/set_person_choices', 'rpc/bring_meal', 'rpc/create_cooking_batch',
    'cooking_batches', 'plan_away', 'plan_away_rules', 'meal_additions', 'day_compensations', 'shopping_extras', 'shopping_skips',
  ],
  people: [
    'rpc/import_health_measurements', 'rpc/sync_daily_activity', 'rpc/save_meal_times', 'rpc/save_day_cutoff',
    'rpc/set_shopping_margin', 'rpc/set_progress_sharing', 'person_profiles', 'body_measurements', 'target_periods', 'progress_reviews', 'food_exclusions',
  ],
  none: [
    'rpc/sync_meal_needs', 'rpc/sync_meal_defaults', 'rpc/sync_shake_doses', 'rpc/missing_shopping', 'rpc/stock_scraps', 'rpc/get_invite_code',
    'rpc/search_mercadona_products', 'rpc/suggest_mercadona_products', 'rpc/reader_invite_status', 'rpc/my_reader_access',
    'rpc/save_push_subscription', 'rpc/save_notification_settings', 'push_subscriptions', 'progress_review_pending',
    'progress_photos', 'diet_import_jobs', 'diet_import_chunks', 'diet_import_drafts',
  ],
}

const byResource = <T extends string>(lists: Partial<Record<T, string[]>>) =>
  new Map((Object.entries(lists) as Array<[T, string[]]>).flatMap(([group, names]) => names.map((name) => [name, group] as const)))
const READ_GROUP = byResource<Group>(READS)
const WRITE_GROUP = byResource<Group | 'none'>(WRITES)

type Stored = { body: string | null; status: number; headers: [string, string][] }
type Entry = { group: Group; value: Stored; at: number; valid: boolean }

const entries = new Map<string, Entry>()
const inFlight = new Map<string, { epoch: number; reply: Promise<Stored> }>()
const listeners = new Set<() => void>()
// Sube con cada escritura: una lectura que salió antes puede traer lo de antes, así que ni se guarda ni se comparte.
let epoch = 0
let writing = 0
let owner: string | null = null
let version = 0
let refreshing = 0
let changed = false

const REST = '/rest/v1/'

export const dataVersion = (): number => version

function announce() {
  version += 1
  listeners.forEach((listener) => listener())
}

// Avisa cuando lo guardado cambia por detrás o al volver a la app: quien lo enseña vuelve a leer.
export function onDataChanged(listener: () => void): () => void {
  if (listeners.size === 0) document.addEventListener('visibilitychange', onVisible)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) document.removeEventListener('visibilitychange', onVisible)
  }
}

function onVisible() {
  if (document.visibilityState !== 'visible') return
  const now = Date.now()
  if ([...entries.values()].some((entry) => !entry.valid || now - entry.at >= FRESH_MS)) announce()
}

export function clearDataCache(): void {
  epoch += 1
  entries.clear()
  inFlight.clear()
  forgetScreens()
}

// Antes de cargar algo que luego se guarda (formularios, sincronizaciones): lo que no sea de ahora mismo se vuelve a pedir.
export function requireFreshData(): void {
  const now = Date.now()
  for (const entry of entries.values()) if (entry.group !== 'reference' && now - entry.at >= FRESH_MS) entry.valid = false
}

// Marca para una carga: `isCurrent()` es false si entre medias se ha guardado (o se está guardando) algo.
export function watchWrites(): { isCurrent: () => boolean } {
  const start = epoch
  const busy = writing > 0
  return { isCurrent: () => !busy && writing === 0 && epoch === start }
}

function invalidate(group: Group | undefined) {
  epoch += 1
  for (const [key, entry] of entries) {
    if (entry.group === 'reference') continue
    // Lo del plan y el stock («live») se vuelve a pedir tras cualquier guardado.
    if (!group || entry.group === group || entry.group === 'live') entries.delete(key)
  }
  forgetScreens()
}

// De quién es la sesión, sin validar la firma: solo sirve para no enseñar a una persona lo de otra.
function ownerOf(authorization: string | null): string | null {
  try {
    const payload = authorization?.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/')
    return payload ? ((JSON.parse(atob(payload)) as { sub?: string }).sub ?? null) : null
  } catch {
    return null
  }
}

const toResponse = ({ body, status, headers }: Stored) => new Response(body, { status, headers })

async function store(reply: Response, method: string): Promise<Stored> {
  const headers = ['content-type', 'content-range'].flatMap((name): [string, string][] => {
    const value = reply.headers.get(name)
    return value === null ? [] : [[name, value]]
  })
  return { body: method === 'HEAD' ? null : await reply.text(), status: reply.status, headers }
}

export function withDataCache(network: typeof fetch): typeof fetch {
  function request(key: string, group: Group, input: string, init: RequestInit | undefined, method: string): Promise<Stored> {
    const running = inFlight.get(key)
    if (running && running.epoch === epoch) return running.reply
    const started = epoch
    const reply = network(input, init).then(async (response) => {
      const value = await store(response, method)
      if (started !== epoch) return value
      if (response.ok) {
        const before = entries.get(key)
        // Tras un guardado propio no queda `before`: quien guarda ya recarga lo suyo.
        if (before && before.value.body !== value.body) changed = true
        entries.delete(key)
        entries.set(key, { group, value, at: Date.now(), valid: true })
        // Muchos días y semanas visitados: se sueltan los más antiguos.
        if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value!)
      } else if (value.status === 401 || value.status === 403) entries.delete(key)
      return value
    })
    const mine = { epoch: started, reply }
    inFlight.set(key, mine)
    refreshing += 1
    const done = () => {
      if (inFlight.get(key) === mine) inFlight.delete(key)
      refreshing -= 1
      // Un solo aviso cuando ha llegado todo, no uno por tabla.
      if (refreshing === 0 && changed) {
        changed = false
        announce()
      }
    }
    reply.then(done, done)
    return reply
  }

  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : null
    const at = url?.indexOf(REST) ?? -1
    if (url === null || at < 0) return network(input, init)
    const resource = url.slice(at + REST.length).split('?')[0]
    const method = (init?.method ?? 'GET').toUpperCase()

    if (method !== 'GET' && method !== 'HEAD') {
      const group = WRITE_GROUP.get(resource)
      if (group === 'none') return network(input, init)
      writing += 1
      try {
        return await network(input, init)
      } finally {
        // También si falla: puede haberse guardado y perderse solo la respuesta.
        writing -= 1
        invalidate(group)
      }
    }

    const group = READ_GROUP.get(resource)
    if (!group) return network(input, init)
    const headers = new Headers(init?.headers)
    const reader = ownerOf(headers.get('authorization'))
    if (reader !== owner) {
      clearDataCache()
      owner = reader
    }
    if (reader === null || init?.signal) return network(input, init)

    const key = [method, url, headers.get('accept'), headers.get('range'), headers.get('prefer')].join(' ')
    const entry = entries.get(key)
    const age = entry ? Date.now() - entry.at : Infinity
    if (entry?.valid && age < maxAge(group)) {
      // Si la actualización falla se queda lo que había; se reintenta en la siguiente lectura.
      if (age >= STALE_MS[group]) request(key, group, url, init, method).catch(() => undefined)
      return toResponse(entry.value)
    }
    return toResponse(await request(key, group, url, init, method))
  }
}

