// Lo único que el MCP puede pedir a la base de datos: GET a estas tablas y vistas. Sin RPC, sin Auth, sin Storage.
// Es la barrera de «solo lectura»: la función usa la clave service_role, así que la RLS no la frena.
export const READABLE_TABLES: ReadonlySet<string> = new Set([
  'body_measurements',
  'cooking_batch_meals',
  'daily_activity',
  'diets',
  'dishes',
  'food_presence',
  'foods',
  'household_members',
  'meal_additions',
  'meal_confirmations',
  'meal_times',
  'person_profiles',
  'plan_away',
  'plan_away_rules',
  'plan_away_skips',
  'plan_choices',
  'plan_person_choices',
  'stock_levels',
])

const TABLE_PATH = /^\/rest\/v1\/([a-z_]+)$/

export function assertReadOnly(method: string, url: string): void {
  const table = TABLE_PATH.exec(new URL(url).pathname)?.[1]
  if (method.toUpperCase() !== 'GET' || table === undefined || !READABLE_TABLES.has(table)) {
    throw new Error(`El MCP es de solo lectura: ${method} no permitido`)
  }
}

export function readOnlyFetch(base: typeof fetch): typeof fetch {
  return async (input, init) => {
    const request = input instanceof Request ? input : null
    assertReadOnly(init?.method ?? request?.method ?? 'GET', request?.url ?? String(input))
    return base(input, init)
  }
}
