// Qué botones y qué comportamiento lleva cada aviso en el APK (issue 73). Puro: la firma del botón se inyecta.
import type { NativeAction, NativeExtras } from './fcm.ts'
import type { DueNotification, PushPayload } from './notifications.ts'

// Un botón que escribe sirve hasta el final del día siguiente al del aviso, como mucho.
const ACTION_LIFETIME_S = 36 * 60 * 60

export type ActionSigner = (claims: { h: string; u: string; d: string; e: number }) => Promise<string>

export async function nativeExtras(
  due: DueNotification,
  payload: PushPayload,
  { actionUrl, sign, nowS }: { actionUrl: string; sign: ActionSigner; nowS: number },
): Promise<NativeExtras> {
  if (due.kind === 'thaw_clear') return { clear: true }
  const actions: NativeAction[] = (payload.actions ?? []).map((action) =>
    action.action === 'dismiss'
      ? { id: 'dismiss', title: action.title }
      : { id: 'open', title: action.title, url: action.url ?? payload.url },
  )
  if ((due.kind === 'shake' || due.kind === 'shake_late') && due.can_take && due.household_id && actionUrl) {
    const token = await sign({ h: due.household_id, u: due.user_id, d: due.meal_date, e: Math.floor(nowS) + ACTION_LIFETIME_S })
    actions.push({ id: 'post', title: 'Tomado', url: actionUrl, token })
  }
  const expiresAt = due.expires_at ? Date.parse(due.expires_at) : Number.NaN
  return {
    actions,
    ...(due.kind === 'thaw' ? { ongoing: true } : {}),
    ...(Number.isFinite(expiresAt) ? { expiresAt } : {}),
  }
}
