import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { readEnv } from './env'

// Lo único que el MCP puede escribir: POST a estas RPC (migración mcp_write). Nada de tablas, Auth ni Storage.
export const WRITABLE_RPCS: ReadonlySet<string> = new Set(['mcp_buy', 'mcp_unbuy', 'mcp_add_shopping_extra', 'mcp_save_diet_draft', 'mcp_add_extra_meal', 'mcp_save_extra_meal', 'mcp_extra_meal_action', 'mcp_confirm_meal', 'mcp_replace_meal', 'mcp_undo_meal', 'mcp_set_plan_choice', 'mcp_shake', 'mcp_set_compensation', 'mcp_sync_meal_needs', 'mcp_sync_meal_defaults', 'mcp_sync_shake_doses', 'mcp_bring_meal', 'mcp_add_stock', 'mcp_remove_stock', 'mcp_move_stock', 'mcp_create_food', 'mcp_create_dish', 'mcp_create_own_option', 'mcp_assign_own_option', 'mcp_edit_food', 'mcp_delete_food', 'mcp_edit_dish', 'mcp_delete_dish', 'mcp_edit_own_option', 'mcp_delete_own_option', 'mcp_add_prepared', 'mcp_remove_dish_stock', 'mcp_fix_stock', 'mcp_household_item', 'mcp_adjust_shopping', 'mcp_set_margin', 'mcp_replace_in_diet', 'mcp_import_receipt', 'mcp_set_away', 'mcp_away_rule', 'mcp_batch', 'mcp_set_diet_week', 'mcp_save_week', 'mcp_same_for_all', 'mcp_set_exclusion'])

const RPC_PATH = /^\/rest\/v1\/rpc\/([a-z_]+)$/

export function assertWritable(method: string, url: string): void {
  const rpc = RPC_PATH.exec(new URL(url).pathname)?.[1]
  if (method.toUpperCase() !== 'POST' || rpc === undefined || !WRITABLE_RPCS.has(rpc)) {
    throw new Error(`El MCP solo puede escribir por sus RPC cerradas: ${method} no permitido`)
  }
}

export function writeOnlyFetch(base: typeof fetch): typeof fetch {
  return async (input, init) => {
    const request = input instanceof Request ? input : null
    assertWritable(init?.method ?? request?.method ?? 'GET', request?.url ?? String(input))
    return base(input, init)
  }
}

// Cliente aparte del de lectura: solo lo usan las herramientas de escritura, que además exigen el token de escritura.
// Se crea al primer uso: en los tests no hay secretos y el cliente no los necesita hasta escribir.
let client: ReturnType<typeof createClient<Database>> | null = null
export function writeClient() {
  client ??= createClient<Database>(readEnv('SUPABASE_URL'), readEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: writeOnlyFetch((input, init) => fetch(input, init)) },
  })
  return client
}

// Las RPC `mcp_*` no están en los tipos generados (`npm run db:types` las trae si se regenera con la base al día): un solo sitio con el molde.
export const writeRpc = (name: string, args: Record<string, unknown>) => writeClient().rpc(name as never, args as never)
