// Lo único que el MCP puede pedir a la base de datos: GET a estas tablas y vistas. Sin RPC, sin Auth, sin Storage.
// Es la barrera de «solo lectura»: la función usa la clave service_role, así que la RLS no la frena.
export const READABLE_TABLES: ReadonlySet<string> = new Set([
  'body_measurements',
  'cooking_batch_meals',
  'daily_activity',
  'diets',
  'dishes',
  'extra_meals',
  'food_presence',
  'foods',
  'household_members',
  'households',
  'meal_additions',
  'meal_confirmations',
  'meal_times',
  'person_profiles',
  'plan_away',
  'plan_away_rules',
  'plan_away_skips',
  'plan_choices',
  'plan_person_choices',
  'shopping_extras',
  'shopping_skips',
  'stock_items',
  'stock_levels',
  'target_periods',
])

const TABLE_PATH = /^\/rest\/v1\/([a-z_]+)$/

// `households` lleva el código de invitación: de ella solo se puede pedir el margen de la compra.
const HOUSEHOLD_COLUMNS = new Set(['shopping_margin_pct'])

export function assertReadOnly(method: string, url: string): void {
  const { pathname, searchParams } = new URL(url)
  const table = TABLE_PATH.exec(pathname)?.[1]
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
