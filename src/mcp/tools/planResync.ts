import { todayISO } from '@/lib/dates'
import { syncMealDefaults } from '@/lib/mealDefaultsSync'
import { syncMealNeeds, type SyncSend } from '@/lib/mealNeedsSync'
import type { Result } from '@/lib/result'
import type { Owner } from '../shared'
import { writeRpc } from '../writeClient'

// Lo que en la app hace `markPlanChanged()` (issue 477): volver a subir qué lleva cada comida y lo que se apunta solo,
// para que un cambio hecho desde aquí no se quede sin efecto hasta que alguien abra la app.
export type Resync = (owner: Owner, now: Date) => Promise<boolean>

type Sync = (householdId: string, today: string, send: SyncSend) => Promise<Result<null>>

export function resyncWith(send: (name: string, args: Record<string, unknown>) => PromiseLike<{ error: unknown }>, syncs: Sync[] = [syncMealNeeds, syncMealDefaults]): Resync {
  return async (owner, now) => {
    const own: SyncSend = (name, args) => send(`mcp_${name}`, { person: owner.userId, ...args })
    const results = await Promise.allSettled(syncs.map((sync) => sync(owner.householdId, todayISO(now), own)))
    const done = results.every((result) => result.status === 'fulfilled' && result.value.error === null)
    if (!done) console.error('mcp', { step: 'resync' })
    return done
  }
}

export const resyncPlan: Resync = resyncWith(writeRpc)

export const RESYNC_NOTE = 'Los avisos y lo que se apunta solo se actualizarán cuando se abra la app.'

// Tras una escritura hecha, vuelve a subir lo que depende del plan; si falla, lo dice sin deshacer nada.
export async function withResync<T extends { hecho: boolean; detalle?: unknown }>(
  owner: Owner,
  now: Date,
  outcome: Promise<T>,
  resync: Resync = resyncPlan,
): Promise<T> {
  const done = await outcome
  if (!done.hecho || (await resync(owner, now))) return done
  return { ...done, detalle: { ...(done.detalle as object), aviso_sincronizacion: RESYNC_NOTE } }
}
