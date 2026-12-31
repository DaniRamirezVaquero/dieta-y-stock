// Envía los avisos push que tocan ahora. Lo llama pg_cron cada 5 min (private.invoke_send_notifications) con la
// cabecera x-cron-secret; verify_jwt = false en config.toml. Nada de endpoints, claves ni textos en los logs.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import * as webpush from 'jsr:@negrel/webpush@0.5.0'
import { signAction } from '../_shared/actionToken.ts'
import { nativeExtras } from '../_shared/nativeExtras.ts'
import {
  createTokenSource,
  parseServiceAccount,
  sendFcmMessage,
  type ServiceAccount,
  type TokenSource,
} from '../_shared/fcm.ts'
import {
  buildPayload,
  deliverAll,
  hasAnyChannel,
  isGoneStatus,
  isValidCronSecret,
  routeSend,
  ttlFor,
  type ChannelSenders,
  type DueNotification,
  type PushSubscriptionRow,
  type SendOutcome,
} from '../_shared/notifications.ts'

const reply = (status: number, body: Record<string, unknown> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

let appServer: webpush.ApplicationServer | null = null

// Se crea una vez por arranque. null si VAPID_KEYS falta o no es válido.
async function getAppServer(): Promise<webpush.ApplicationServer | null> {
  if (appServer) return appServer
  try {
    const keys = JSON.parse(Deno.env.get('VAPID_KEYS') ?? '')
    const vapidKeys = await webpush.importVapidKeys(keys, { extractable: false })
    appServer = await webpush.ApplicationServer.new({
      contactInformation: Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com',
      vapidKeys,
    })
    return appServer
  } catch {
    return null
  }
}

type Fcm = { account: ServiceAccount; tokens: TokenSource }
let fcm: Fcm | null = null

// Se crea una vez por arranque. null si FCM_SERVICE_ACCOUNT falta o no es válido.
function getFcm(): Fcm | null {
  if (fcm) return fcm
  const account = parseServiceAccount(Deno.env.get('FCM_SERVICE_ACCOUNT') ?? '')
  if (!account) return null
  fcm = { account, tokens: createTokenSource(account, fetch) }
  return fcm
}

const logFcm = (entry: Record<string, unknown>) => console.error('send-notifications', entry)

async function sendWeb(
  server: webpush.ApplicationServer,
  due: DueNotification,
  subscription: Extract<PushSubscriptionRow, { channel: 'web' }>,
): Promise<SendOutcome> {
  try {
    const subscriber = server.subscribe({
      endpoint: subscription.endpoint,
      keys: { p256dh: subscription.p256dh, auth: subscription.auth },
    })
    await subscriber.pushTextMessage(JSON.stringify(buildPayload(due)), {
      ttl: ttlFor(due.kind),
      urgency: webpush.Urgency.High,
    })
    return { ok: true, gone: false }
  } catch (error) {
    const status = (error as { response?: { status?: number } })?.response?.status ?? 0
    const gone =
      (error instanceof webpush.PushMessageError && error.isGone()) || isGoneStatus(status)
    if (!gone) console.error('send-notifications', { step: 'push', channel: 'web', status })
    return { ok: false, gone }
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' })
  if (!isValidCronSecret(req.headers.get('x-cron-secret'), Deno.env.get('NOTIFICATIONS_CRON_SECRET') ?? '')) {
    return reply(401, { error: 'unauthorized' })
  }

  // Sin ningún canal configurado no se reclama nada: así no se gastan los avisos.
  const server = await getAppServer()
  const channel = getFcm()
  const senders: ChannelSenders = {
    web: server ? (due, subscription) => sendWeb(server, due, subscription) : null,
    fcm: channel
      ? async (due, subscription) => {
          const payload = buildPayload(due)
          const native = subscription.native_ui
            ? await nativeExtras(due, payload, {
                actionUrl: `${Deno.env.get('SUPABASE_URL') ?? ''}/functions/v1/notification-action`,
                sign: (claims) => signAction(Deno.env.get('NOTIFICATIONS_CRON_SECRET') ?? '', claims),
                nowS: Date.now() / 1000,
              })
            : undefined
          return sendFcmMessage(channel.account, channel.tokens, fetch, subscription.endpoint, payload, ttlFor(due.kind), logFcm, native)
        }
      : null,
  }
  if (!hasAnyChannel(senders)) {
    console.error('send-notifications', { step: 'config', reason: 'no_channels' })
    return reply(503, { error: 'push_not_configured' })
  }
  if (!server) console.error('send-notifications', { step: 'config', reason: 'vapid' })
  if (!channel) console.error('send-notifications', { step: 'config', reason: 'fcm' })

  const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
  const { data, error } = await admin.rpc('claim_due_notifications')
  if (error) {
    console.error('send-notifications', { step: 'claim', reason: error.code })
    return reply(500, { error: 'claim_failed' })
  }

  const due = (data ?? []) as DueNotification[]
  const { sent, failed } = await deliverAll(
    due,
    routeSend(senders),
    async (result) => {
      // La retirada y la puesta al día del fijado no son envíos nuevos: no tocan el registro del aviso original
      // (si fallaran, se borraría y volvería a salir sonando).
      if (due.some((item) => item.log_id === result.log_id && (item.kind === 'thaw_clear' || item.silent))) return null
      const { error: recordError } = await admin.rpc('record_notification_result', result)
      return recordError ? (recordError.code ?? 'rpc') : null
    },
    { onError: (step, reason) => console.error('send-notifications', { step, reason }) },
  )

  return reply(200, { claimed: due.length, sent, failed })
})
