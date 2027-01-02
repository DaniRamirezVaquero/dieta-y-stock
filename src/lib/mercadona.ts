import { FunctionsHttpError } from '@supabase/supabase-js'
import { LOAD_FAILED, MERCADONA_UNAVAILABLE, catalogErrorMessage } from '@/lib/catalogErrors'
import { PRODUCT_COLUMNS, toMercadonaProduct, type MercadonaProduct } from '@/lib/mercadonaFormat'
import { receiptAlias } from '@/lib/receipt/receiptMatch'
import { failure, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'
import { normalizeSearch } from '@/lib/text'

const MIN_QUERY_LENGTH = 2
// El máximo que admite la RPC: se pide una vez y «Ver más» no vuelve a la red.
const SEARCH_LIMIT = 20
const NOT_FOUND_STATUS = 404

// Ámbito de la búsqueda en la copia: 'food' comida y bebida (ficha de alimento, buscadores de alimentos),
// 'household' solo casa (droguería, limpieza…) y 'all' todo (añadir a la lista, ticket). Por defecto, comida:
// quien busque alimentos nunca recibe detergente.
export type MercadonaSearchScope = 'food' | 'household' | 'all'

// Pasillo de la tienda: la subcategoría, su sección (raíz) y su orden en la tienda online (null hasta el sync).
export type MercadonaAisle = { name: string; rootId: number; rootName: string | null; position: number | null }

// Todas las subcategorías de la copia (unos cientos), para agrupar la lista de la compra por sección.
export async function fetchMercadonaAisles(): Promise<Result<Map<number, MercadonaAisle>>> {
  const { data, error } = await supabase.from('mercadona_categories').select('id, name, root_id, root_name, position')
  if (error) return failure(MERCADONA_UNAVAILABLE)
  const aisles = data.map((row): [number, MercadonaAisle] => [
    row.id,
    { name: row.name, rootId: row.root_id, rootName: row.root_name, position: row.position },
  ])
  return { data: new Map(aisles), error: null }
}

// Búsqueda en la copia. Se normaliza aquí igual que search_name en el servidor; con menos de 2 caracteres no se llama.
export async function searchMercadonaProducts(
  query: string,
  scope: MercadonaSearchScope = 'food',
): Promise<Result<MercadonaProduct[]>> {
  const q = normalizeSearch(query)
  if (q.length < MIN_QUERY_LENGTH) return { data: [], error: null }
  const { data, error } = await supabase.rpc('search_mercadona_products', { q, lim: SEARCH_LIMIT, scope })
  if (error) return failure(MERCADONA_UNAVAILABLE)
  return { data: data.map(toMercadonaProduct), error: null }
}

// Propuestas para todas las líneas nuevas del ticket: una RPC y una consulta, nunca N. Clave = receiptAlias(descripción).
export async function suggestMercadonaProducts(
  descriptions: readonly string[],
  scope: MercadonaSearchScope = 'food',
  // `get`: la misma RPC por GET (la función del MCP solo lee así). El array viaja como «{a,b}»: sin comas ni llaves.
  options: { get?: boolean } = {},
): Promise<Result<Map<string, MercadonaProduct[]>>> {
  const aliases = [...new Set(descriptions.map(receiptAlias).filter((alias) => alias.length >= MIN_QUERY_LENGTH))]
  if (aliases.length === 0) return { data: new Map(), error: null }

  const sent = new Map(aliases.map((alias) => [options.get ? alias.replace(/[,{}"\\]/g, ' ').replace(/\s+/g, ' ').trim() : alias, alias]))
  const args = { queries: [...sent.keys()], scope }
  const { data: picks, error } = await (options.get
    ? supabase.rpc('suggest_mercadona_products', args, { get: true })
    : supabase.rpc('suggest_mercadona_products', args))
  if (error) return failure(MERCADONA_UNAVAILABLE)
  if (picks.length === 0) return { data: new Map(), error: null }

  const ids = [...new Set(picks.map((pick) => pick.product_id))]
  const { data: rows, error: productsError } = await supabase
    .from('mercadona_products')
    .select(PRODUCT_COLUMNS)
    .in('id', ids)
  if (productsError) return failure(MERCADONA_UNAVAILABLE)

  const byId = new Map(rows.map((row) => [row.id, toMercadonaProduct(row)]))
  const out = new Map<string, MercadonaProduct[]>()
  for (const pick of [...picks].sort((a, b) => a.rank - b.rank)) {
    const product = byId.get(pick.product_id)
    if (!product) continue
    const key = sent.get(pick.query) ?? pick.query
    out.set(key, [...(out.get(key) ?? []), product])
  }
  return { data: out, error: null }
}

// Qué falló en mercadona-product: «ean_not_found» (el producto existe pero sin código de barras), «product_not_found»
// (404 sin más detalle) o «mercadona_unavailable». El cuerpo del error lleva { error: '<clave>' }.
async function errorKey(error: unknown): Promise<string> {
  if (!(error instanceof FunctionsHttpError)) return 'mercadona_unavailable'
  const response = error.context as Response
  if (response.status !== NOT_FOUND_STATUS) return 'mercadona_unavailable'
  try {
    const body: unknown = await response.json()
    const key = typeof body === 'object' && body !== null && 'error' in body ? (body as { error: unknown }).error : null
    if (key === 'ean_not_found') return key
  } catch {
    // Cuerpo ilegible: se queda con el 404 genérico.
  }
  return 'product_not_found'
}

// El EAN no viene en el listado: la Edge Function lo pide a Mercadona bajo demanda y lo guarda en la copia.
export async function fetchProductEan(productId: string): Promise<Result<string>> {
  const { data, error } = await supabase.functions.invoke<{ ean?: string }>('mercadona-product', { body: { productId } })
  if (error) {
    return failure(catalogErrorMessage({ message: await errorKey(error) }, LOAD_FAILED))
  }
  if (!data?.ean) return failure(catalogErrorMessage({ message: 'mercadona_unavailable' }, LOAD_FAILED))
  return { data: data.ean, error: null }
}
