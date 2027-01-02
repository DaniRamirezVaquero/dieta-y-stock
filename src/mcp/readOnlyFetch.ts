// Lo único que el MCP puede pedir a la base de datos: GET a estas tablas y vistas (y a la función de lectura de abajo).
// Sin más RPC, sin Auth, sin Storage.
// Es la barrera de «solo lectura»: la función usa la clave service_role, así que la RLS no la frena.
export const READABLE_TABLES: ReadonlySet<string> = new Set([
  'body_measurements',
  'cooking_batch_meals',
  'daily_activity',
  'day_compensations',
  'diets',
  'dishes',
  'extra_meals',
  'food_exclusions',
  'food_presence',
  'food_swaps',
  'foods',
  'household_members',
  'households',
  'meal_additions',
  'meal_confirmations',
  'meal_times',
  'mercadona_products',
  'own_options',
  'person_profiles',
  'plan_away',
  'plan_away_rules',
  'plan_away_skips',
  'plan_choices',
  'plan_person_choices',
  'receipt_aliases',
  'receipts',
  'shopping_extras',
  'shopping_skips',
  'stock_items',
  'stock_levels',
  'target_periods',
])

// Funciones `stable` que se pueden llamar por GET (PostgREST las ejecuta en una transacción de solo lectura).
// `mercadona_products` es la copia global del surtido, sin datos de la casa ni precios (issue 285).
// `mcp_*_state` dicen qué se perdería al borrar algo del catálogo, sin nombrar nada personal de la otra persona (474).
const READABLE_RPCS: ReadonlySet<string> = new Set(['lightened_meals', 'search_mercadona_products', 'mcp_food_state', 'mcp_dish_state', 'mcp_own_option_state', 'suggest_mercadona_products'])

const TABLE_PATH = /^\/rest\/v1\/([a-z_]+)$/
const RPC_PATH = /^\/rest\/v1\/rpc\/([a-z_]+)$/

// `households` lleva el código de invitación: de ella solo se puede pedir el margen de la compra.
const HOUSEHOLD_COLUMNS = new Set(['shopping_margin_pct'])

export function assertReadOnly(method: string, url: string): void {
  const { pathname, searchParams } = new URL(url)
  const table = TABLE_PATH.exec(pathname)?.[1]
  const rpc = RPC_PATH.exec(pathname)?.[1]
  if (method.toUpperCase() === 'GET' && rpc !== undefined && READABLE_RPCS.has(rpc)) return
  if (method.toUpperCase() !== 'GET' || table === undefined || !READABLE_TABLES.has(table)) {
    throw new Error(`El MCP es de solo lectura: ${method} no permitido`)
  }
  if (table === 'households' && !(searchParams.get('select') ?? '').split(',').every((column) => HOUSEHOLD_COLUMNS.has(column))) {
    throw new Error('El MCP solo puede leer el margen de la compra de `households`')
  }
}

export function readOnlyFetch(base: typeof fetch): typeof fetch {
  return async (input, init) => {
    const request = input instanceof Request ? input : null
    assertReadOnly(init?.method ?? request?.method ?? 'GET', request?.url ?? String(input))
    return base(input, init)
  }
}
