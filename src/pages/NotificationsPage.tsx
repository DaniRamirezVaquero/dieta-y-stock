import { Link } from 'react-router'
import { BellOff, Check, Smartphone, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '@/auth/useAuth'
import { backFrom } from '@/components/useBackTarget'
import { BackLink } from '@/components/BackLink'
import { NotificationsSkeleton } from '@/components/screenSkeletons'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import {
  deletePushSubscription,
  fetchNotificationSettings,
  hasNativeDevice,
  isEndpointRegistered,
  saveNotificationSettings,
  savePushSubscription,
  type NotificationSettings,
} from '@/lib/notifications'
import { PreferencesForm } from '@/pages/notifications/PreferencesForm'
import { isNativeApp } from '@/platform/native'
import { PUSH_DENIED, PUSH_DENIED_NATIVE, pushPlatform, type PushPlatform, type PushState } from '@/platform/push'
import { TEXT_LINK } from '@/pages/today/textLink'
import { profilePath, ROUTES } from '@/routes/paths'

export const UNSUPPORTED_TEXT = 'Este navegador no recibe avisos. Instala la app en Android desde Chrome (menú › Instalar app).'
// Solo en un APK sin el plugin de avisos (el de la fase 12a): hay que rehacerlo.
export const NATIVE_UPDATE_TEXT =
  'Actualiza la app de Android para recibir los avisos aquí. Mientras, llegan por la versión que instalas desde Chrome.'
export const SUBSCRIBED_TEXT = 'Este móvil recibe tus avisos.'
// En la PWA, si esta persona tiene la app de Android con avisos: el servidor envía por ahí y solo usa la PWA de respaldo.
export const ELSEWHERE_SUMMARY = 'Tus avisos llegan a la app de Android.'
export const NATIVE_ELSEWHERE_TEXT =
  'Ya recibes los avisos en la app de Android. Aquí solo llegarán si la app de Android deja de recibirlos.'
export const BACKUP_ENABLED_TEXT = 'Activados aquí como respaldo'
export const ENABLE_ALSO_HERE = 'Activar también aquí'
export const SETTINGS_LOAD_FAILED = 'No hemos podido cargar tus avisos. Vuelve a intentarlo en un momento.'
export const DISABLE_SERVER_FAILED =
  'Este móvil ya no recibirá avisos, pero no hemos podido borrarlo del servidor. Inténtalo de nuevo más tarde.'
export const UNDO_FAILED = 'Tampoco hemos podido deshacer la suscripción de este móvil. Vuelve a pulsar «Activar avisos».'

type DeviceCardProps = {
  state: PushState
  native: boolean
  // PWA con la app de Android registrada para esta persona.
  elsewhere: boolean
  busy: boolean
  error: string | null
  onEnable: () => void
  onDisable: () => void
  onRecheck: () => void
}

const WARNING_BLOCK = 'flex items-start gap-2 rounded-card bg-warning-soft px-3 py-2.5 text-[13.5px] text-warning-foreground'
const INFO_BLOCK = 'flex items-start gap-2 rounded-card bg-secondary px-3 py-2.5 text-[13.5px] text-secondary-foreground'

// Aviso de qué hace este móvil cuando la app de Android ya recibe los avisos (solo en la PWA).
function ElsewhereNote({ backup }: { backup: boolean }) {
  return (
    <div role="status" className={INFO_BLOCK}>
      <Smartphone className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
      <div className="flex flex-col gap-0.5">
        {backup && <span className="font-[650]">{BACKUP_ENABLED_TEXT}</span>}
        <span>{NATIVE_ELSEWHERE_TEXT}</span>
      </div>
    </div>
  )
}

// «En este móvil»: el permiso se pide solo al pulsar «Activar avisos», nunca al cargar la pantalla.
function DeviceCard({ state, native, elsewhere, busy, error, onEnable, onDisable, onRecheck }: DeviceCardProps) {
  return (
    <Card>
      <CardTitle>En este móvil</CardTitle>
      {elsewhere && state !== 'unsupported' && <CardDescription>{ELSEWHERE_SUMMARY}</CardDescription>}
      {state === 'unsupported' && !native && <CardDescription>{UNSUPPORTED_TEXT}</CardDescription>}
      {state === 'unsupported' && native && (
        <p role="status" className={WARNING_BLOCK}>
          <TriangleAlert className="size-5 shrink-0" strokeWidth={1.9} aria-hidden />
          <span>{NATIVE_UPDATE_TEXT}</span>
        </p>
      )}
      {state === 'denied' && (
        <>
          {elsewhere && <ElsewhereNote backup={false} />}
          <p role="status" className={WARNING_BLOCK}>
            <BellOff className="size-5 shrink-0" strokeWidth={1.9} aria-hidden />
            <span>{native ? PUSH_DENIED_NATIVE : PUSH_DENIED}</span>
          </p>
          <Button type="button" variant="outline" onClick={onRecheck}>
            Ya los he activado
          </Button>
        </>
      )}
      {state === 'prompt' && (
        <>
          {elsewhere && <ElsewhereNote backup={false} />}
          <Button type="button" variant={elsewhere ? 'outline' : 'default'} onClick={onEnable} disabled={busy}>
            {busy ? 'Activando…' : elsewhere ? ENABLE_ALSO_HERE : 'Activar avisos'}
          </Button>
        </>
      )}
      {state === 'subscribed' && (
        <>
          {elsewhere ? (
            <ElsewhereNote backup />
          ) : (
            <p role="status" className="flex items-center gap-1.5 text-body font-[650] text-primary">
              <Check className="size-5" strokeWidth={1.9} aria-hidden />
              {SUBSCRIBED_TEXT}
            </p>
          )}
          <Button type="button" variant="outline" onClick={onDisable} disabled={busy}>
            {busy ? 'Desactivando…' : 'Desactivar en este móvil'}
          </Button>
        </>
      )}
      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-body text-destructive">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
          {error}
        </p>
      )}
    </Card>
  )
}

type LoadState =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; push: PushState; settings: NotificationSettings; elsewhere: boolean }

// El móvil cuenta como suscrito solo si el endpoint del navegador está guardado para ESTA cuenta: si otra persona lo
// usó antes en el mismo móvil, aquí es «prompt» y «Activar avisos» lo reasigna a quien está conectado.
async function readPush(platform: PushPlatform): Promise<PushState> {
  const state = await platform.state()
  if (state !== 'subscribed') return state
  const endpoint = await platform.endpoint()
  if (!endpoint) return 'prompt'
  const registered = await isEndpointRegistered(endpoint)
  if (registered.error) throw new Error(registered.error.message)
  return registered.data ? 'subscribed' : 'prompt'
}

// Solo en la PWA: ¿esta persona tiene la app de Android con avisos? Un fallo de esta consulta no rompe la pantalla.
async function readElsewhere(native: boolean, householdId: string): Promise<boolean> {
  if (native) return false
  try {
    return (await hasNativeDevice(householdId)).data === true
  } catch {
    return false
  }
}

// La plataforma se inyecta para poder probar la pantalla sin navegador con push.
export function NotificationsPage({
  platform = pushPlatform(),
  native = isNativeApp(),
}: {
  platform?: PushPlatform
  // Dentro del APK de Android el texto cambia (permiso en Ajustes, APK sin plugin); se inyecta para probarlo.
  native?: boolean
}) {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const userId = auth.status === 'signedIn' ? auth.session.user.id : undefined
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [busy, setBusy] = useState(false)
  const [deviceError, setDeviceError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!householdId || !userId) return
    let ignore = false
    Promise.all([readPush(platform), fetchNotificationSettings(householdId, userId), readElsewhere(native, householdId)])
      .then(([push, settings, elsewhere]) => {
        if (ignore) return
        setState(settings.data ? { status: 'ready', push, settings: settings.data, elsewhere } : { status: 'failed' })
      })
      .catch(() => {
        if (!ignore) setState({ status: 'failed' })
      })
    return () => {
      ignore = true
    }
  }, [householdId, userId, platform, native, attempt])

  const setPush = useCallback(
    (push: PushState) => setState((current) => (current.status === 'ready' ? { ...current, push } : current)),
    [],
  )

  // Vuelve a leer el estado del móvil sin tocar las preferencias (p. ej. al volver de los ajustes del navegador).
  const recheck = useCallback(async () => {
    try {
      setPush(await readPush(platform))
    } catch {
      // Se queda como estaba.
    }
  }, [platform, setPush])

  const blocked = state.status === 'ready' && state.push === 'denied'
  useEffect(() => {
    if (!blocked) return
    const onReturn = () => {
      if (document.visibilityState === 'visible') void recheck()
    }
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('focus', onReturn)
    return () => {
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('focus', onReturn)
    }
  }, [blocked, recheck])

  if (!householdId || !userId) return null

  function retry() {
    setState({ status: 'loading' })
    setAttempt((current) => current + 1)
  }

  async function enable() {
    if (!householdId) return
    setBusy(true)
    setDeviceError(null)
    const subscribed = await platform.subscribe()
    if (subscribed.error) {
      // Permiso bloqueado: lo explica la tarjeta en su estado «denied»; otro fallo, el mensaje.
      const now = await platform.state()
      setPush(now)
      setDeviceError(now === 'denied' ? null : subscribed.error.message)
      setBusy(false)
      return
    }
    const saved = await savePushSubscription(householdId, subscribed.data)
    if (saved.error) {
      // Sin guardar en el servidor no habría avisos: se deshace para no mostrar «activado» en falso.
      const undone = await platform.unsubscribe()
      setDeviceError(undone.error ? `${saved.error.message} ${UNDO_FAILED}` : saved.error.message)
      setPush('prompt')
    } else {
      setPush('subscribed')
    }
    setBusy(false)
  }

  async function disable() {
    setBusy(true)
    setDeviceError(null)
    const removed = await platform.unsubscribe()
    if (removed.error) {
      setDeviceError(removed.error.message)
    } else {
      // El navegador ya no recibe: el estado es «prompt» aunque el servidor no responda.
      setPush('prompt')
      if (removed.data) {
        const deleted = await deletePushSubscription(removed.data)
        if (deleted.error) setDeviceError(DISABLE_SERVER_FAILED)
      }
    }
    setBusy(false)
  }

  async function save(settings: NotificationSettings): Promise<string | null> {
    if (!householdId) return null
    const { error } = await saveNotificationSettings(householdId, settings)
    return error ? error.message : null
  }

  return (
    <>
      <BackLink to={ROUTES.more} label="Más" />
      <PageHeader title="Avisos" subtitle="Qué te avisa el móvil y cuándo." />
      {state.status === 'loading' && <NotificationsSkeleton />}
      {state.status === 'failed' && (
        <Card>
          <p role="alert" className="flex items-start gap-1.5 text-body text-destructive">
            <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
            {SETTINGS_LOAD_FAILED}
          </p>
          <Button type="button" variant="outline" onClick={retry}>
            Reintentar
          </Button>
        </Card>
      )}
      {state.status === 'ready' && (
        <div className="flex flex-col gap-2">
          <DeviceCard
            state={state.push}
            native={native}
            elsewhere={state.elsewhere}
            busy={busy}
            error={deviceError}
            onEnable={enable}
            onDisable={disable}
            onRecheck={() => void recheck()}
          />
          <PreferencesForm
            initial={state.settings}
            onSave={save}
            scheduleLink={
              <Link to={profilePath(userId)} state={backFrom(ROUTES.notifications, 'Avisos')} className={TEXT_LINK}>
                Según tu horario de comidas
              </Link>
            }
          />
        </div>
      )}
    </>
  )
}
