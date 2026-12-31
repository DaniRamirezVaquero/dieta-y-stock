// Copia el surtido de Mercadona (sin precios) por lotes. Lo llama pg_cron cada hora (private.invoke_mercadona_sync)
// con la cabecera x-cron-secret; verify_jwt = false en config.toml. Solo logs con { step, status|reason }.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { isLocalSupabaseUrl } from '../_shared/gemini.ts'
import { isValidCronSecret } from '../_shared/notifications.ts'
import {
  apiUrl,
  FETCH_TIMEOUT_MS,
  mercadonaSubcategories,
  NON_FOOD_ROOT_IDS,
  pickStaleCategories,
  productsOfCategory,
  SYNC_BATCH,
  TIME_BUDGET_MS,
  toProductRow,
  treeIsStale,
  UNPUBLISH_AFTER_DAYS,
  type ProductRow,
} from '../_shared/mercadona.ts'
import { FAKE_TREE, fakeCategory } from '../_shared/mercadonaFake.ts'

const reply = (status: number, body: Record<string, unknown> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const MS_PER_DAY = 86_400_000

// Un error de Supabase no se ignora: queda en el log (solo paso y código, nunca datos) y, si sin ello no hay nada
// que copiar, la respuesta es un 500 para que el cron lo vea.
const logFailure = (step: string, error: { code?: string } | null): boolean => {
  if (error) console.error('mercadona-sync', { step, reason: error.code ?? 'unknown' })
  return error !== null
}

async function getJson(url: string): Promise<{ ok: true; json: unknown } | { ok: false; status: number }> {
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
    if (!res.ok) return { ok: false, status: res.status }
    return { ok: true, json: await res.json() }
  } catch {
    return { ok: false, status: 0 }
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' })
  if (!isValidCronSecret(req.headers.get('x-cron-secret'), Deno.env.get('NOTIFICATIONS_CRON_SECRET') ?? '')) {
    return reply(401, { error: 'unauthorized' })
  }

  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
  // El modo falso solo vale contra un Supabase local: en la nube se ignora aunque la variable esté puesta.
  const fake = Deno.env.get('MERCADONA_FAKE') === '1' && isLocalSupabaseUrl(url)
  const warehouse = Deno.env.get('MERCADONA_WAREHOUSE') ?? ''
  const started = Date.now()
  const now = new Date()
  const nowIso = now.toISOString()

  // 1. Árbol de categorías: solo si no hay, tiene más de 7 días o aún no hay raíces de casa (repoblación).
  const { data: latest, error: latestError } = await admin
    .from('mercadona_categories')
    .select('seen_at')
    .order('seen_at', { ascending: false })
    .limit(1)
  if (logFailure('read_tree_date', latestError)) return reply(500, { error: 'read_failed' })
  // Categorías sin posición (anteriores a los pasillos de la fase 31): el árbol se vuelve a pedir para rellenarla.
  const { count: unplaced, error: unplacedError } = await admin
    .from('mercadona_categories')
    .select('id', { count: 'exact', head: true })
    .is('position', null)
  if (logFailure('read_unplaced', unplacedError)) return reply(500, { error: 'read_failed' })
  const { count: householdRoots, error: householdError } = await admin
    .from('mercadona_categories')
    .select('id', { count: 'exact', head: true })
    .in('root_id', [...NON_FOOD_ROOT_IDS])
  if (logFailure('read_household_roots', householdError)) return reply(500, { error: 'read_failed' })
  if (treeIsStale(latest?.[0]?.seen_at ?? null, now, (householdRoots ?? 0) > 0) || (unplaced ?? 0) > 0) {
    const tree = fake ? { ok: true as const, json: FAKE_TREE } : await getJson(apiUrl('categories/', warehouse))
    if (!tree.ok) {
      console.error('mercadona-sync', { step: 'tree', status: tree.status })
      return reply(502, { error: 'upstream' })
    }
    const subs = mercadonaSubcategories(tree.json)
    if (subs.length === 0) {
      console.error('mercadona-sync', { step: 'tree', reason: 'empty' })
      return reply(502, { error: 'upstream' })
    }
    const { error } = await admin
      .from('mercadona_categories')
      .upsert(subs.map((s) => ({ id: s.id, name: s.name, root_id: s.rootId, root_name: s.rootName, position: s.position, seen_at: nowIso })), { onConflict: 'id' })
    if (error) {
      console.error('mercadona-sync', { step: 'tree', reason: error.code })
      return reply(500, { error: 'write_failed' })
    }
    // Las que ya no están en el árbol (los productos no se tocan).
    const { error: pruneError } = await admin.from('mercadona_categories').delete().lt('seen_at', nowIso)
    logFailure('prune_categories', pruneError)
  }

  // 2-3. Lote de categorías pendientes, en serie y con control de tiempo.
  const { data: categories, error: categoriesError } = await admin.from('mercadona_categories').select('id, synced_at, root_id')
  if (logFailure('read_categories', categoriesError)) return reply(500, { error: 'read_failed' })
  const batch = pickStaleCategories(categories ?? [], now, SYNC_BATCH)
  let done = 0
  let products = 0
  let failed = 0
  for (const id of batch) {
    if (Date.now() - started >= TIME_BUDGET_MS) break
    const res = fake ? { ok: true as const, json: fakeCategory(id) } : await getJson(apiUrl(`categories/${id}/`, warehouse))
    if (!res.ok) {
      console.error('mercadona-sync', { step: 'category', status: res.status })
      failed++
      continue
    }
    const rows = productsOfCategory(res.json)
      .map((p) => toProductRow(p, id, nowIso))
      .filter((r): r is ProductRow => r !== null)
    // Un producto puede salir en dos subcategorías: el último gana.
    const unique = [...new Map(rows.map((r) => [r.id, r])).values()]
    if (unique.length > 0) {
      const { error } = await admin.from('mercadona_products').upsert(unique, { onConflict: 'id' })
      if (error) {
        console.error('mercadona-sync', { step: 'products', reason: error.code })
        failed++
        continue
      }
    }
    const { error: markError } = await admin.from('mercadona_categories').update({ synced_at: nowIso }).eq('id', id)
    // Sin la marca la categoría se volvería a pedir en el próximo lote: cuenta como fallo, no como copiada.
    if (logFailure('mark_synced', markError)) {
      failed++
      continue
    }
    done++
    products += unique.length
  }

  // 4. Lo que lleva 30 días sin verse se despublica (nunca se borra: los vínculos se conservan).
  const cutoff = new Date(now.getTime() - UNPUBLISH_AFTER_DAYS * MS_PER_DAY).toISOString()
  const { error: unpublishError } = await admin.from('mercadona_products').update({ published: false }).lt('seen_at', cutoff)
  logFailure('unpublish', unpublishError)

  return reply(200, { categories: done, products, failed })
})
