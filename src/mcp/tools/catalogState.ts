import { supabase } from '@/lib/supabase'
import type { Owner } from '../shared'

// Lo común a consultar, editar y borrar catálogo (issue 474).

// Las RPC `mcp_*_state` son `stable` y se piden por GET, que es lo único que admite el cliente de lectura.
export async function loadState<T>(rpc: string, owner: Owner, args: Record<string, string>): Promise<T> {
  const { data, error } = await supabase.rpc(rpc as never, { person: owner.userId, hid: owner.householdId, ...args } as never, {
    get: true,
  })
  if (error) throw new Error(error.message)
  return data as unknown as T
}

// Antes y después solo de lo cambiado.
export function diff(before: Record<string, unknown>, after: Record<string, unknown>) {
  return Object.fromEntries(
    Object.keys(after)
      .filter((field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]))
      .map((field) => [field, { antes: before[field], despues: after[field] }]),
  )
}
