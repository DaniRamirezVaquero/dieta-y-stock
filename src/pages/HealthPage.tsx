import { ChevronRight, HeartPulse, ShieldCheck, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { backFrom } from '@/components/useBackTarget'
import { useBackTarget } from '@/components/useBackTarget'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { HealthSkeleton } from '@/components/screenSkeletons'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { activitySince, fetchDailyActivity } from '@/lib/activity'
import { formatDayRecent, todayISO } from '@/lib/dates'
import { importedSummary, type ImportedSummary } from '@/lib/healthImported'
import {
  isConnectedFor,
  readHealthLocal,
  syncHealth,
  writeHealthLocal,
  type HealthSyncSummary,
} from '@/lib/healthSync'
import { fetchMeasurements, fetchProfiles } from '@/lib/profiles'
import { targetFor } from '@/lib/targets'
import {
  HEALTH_METRICS,
  healthPlatform,
  type HealthAvailability,
  type HealthMetric,
  type HealthPlatform,
} from '@/platform/health'
import { profilePath, ROUTES } from '@/routes/paths'
import { HealthImportedCard } from './HealthImportedCard'

export const WEB_TEXT =
  'Esto funciona en la app de Android (icono «Táper» instalado desde el APK), no en el navegador ni en la versión instalada desde Chrome. Allí trae el peso y la actividad solos.'
export const UNAVAILABLE_TEXT =
  'Health Connect no está disponible en este móvil. Instálalo o actualízalo desde Google Play y vuelve aquí.'
export const PROMPT_TEXT =
  'Trae tu peso, tu % de grasa y tu actividad desde Health Connect. La app solo lee estos datos: no escribe nada en Health Connect.'
export const PARTIAL_TEXT = 'Faltan permisos en Health Connect:'
export const STATUS_TEXT = { disconnected: 'Sin conectar', connected: 'Conectado', partial: 'Faltan permisos' } as const
export const CONNECTED_TEXT = STATUS_TEXT.connected
export const MISSING_EFFECT: Record<HealthMetric, string> = {
  weight: 'Sin peso no se traen tus medidas.',
  bodyFat: 'Sin % de grasa el objetivo se calcula con otra fórmula.',
  steps: 'Sin pasos no se guardan tus pasos diarios.',
  calories: 'Sin kcal activas no se usa tu actividad real.',
  totalCalories: 'Sin kcal totales no hay respaldo si faltan las activas.',
}
export const PROFILE_NOTE =
  'Para que cuente en tu objetivo, activa «Usar mi actividad real (Health Connect)» en tu perfil.'
export const STOP_SYNC_LABEL = 'Dejar de sincronizar en este móvil'
export const STOP_SYNC_NOTE = 'Los permisos se quitan en los ajustes de Health Connect.'
export const PRIVACY_PATH = '/privacypolicy.html'
export const IMPORTED_FAILED_TEXT = 'No hemos podido cargar lo importado.'

const METRIC_LABEL: Record<HealthMetric, string> = {
  weight: 'peso',
  bodyFat: '% de grasa',
  steps: 'pasos',
  calories: 'kcal activas',
  totalCalories: 'kcal totales',
}

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`

// «Traídas 2 medidas y 7 días de actividad.», o «Todo al día.» si no hay nada nuevo; añade qué no se pudo leer.
export function summaryText(summary: HealthSyncSummary): string {
  const failed =
    summary.failed && summary.failed.length > 0
      ? ` No se ha podido leer: ${summary.failed.map((metric) => METRIC_LABEL[metric]).join(', ')}.`
      : ''
  if (summary.measurements === 0 && summary.activityDays === 0) return `Todo al día.${failed}`
  const measures = plural(summary.measurements, 'medida', 'medidas')
  const days = plural(summary.activityDays, 'día de actividad', 'días de actividad')
  return `Traídas ${measures} y ${days}.${failed}`
}

const hourOf = (iso: string): string =>
  new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })

type DeviceState = { availability: HealthAvailability; granted: HealthMetric[] }

type HealthPageProps = { platform?: HealthPlatform }

// La plataforma se inyecta para probar la pantalla sin Health Connect. El permiso se pide solo al pulsar «Conectar».
export function HealthPage({ platform = healthPlatform() }: HealthPageProps) {
  const back = useBackTarget({ to: ROUTES.more, label: 'Más' })
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const userId = auth.status === 'signedIn' ? auth.session.user.id : undefined
  const [device, setDevice] = useState<DeviceState | null>(null)
  const [local, setLocal] = useState(readHealthLocal)
  const [busy, setBusy] = useState<'connect' | 'sync' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [imported, setImported] = useState<ImportedSummary | null>(null)
  const [importedFailed, setImportedFailed] = useState(false)

  const refresh = useCallback(async () => {
    const availability = await platform.availability()
    const granted = availability === 'available' ? await platform.granted() : []
    setDevice({ availability, granted })
  }, [platform])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Al volver de los permisos de Health Connect se recomprueba lo concedido.
  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onReturn)
    return () => document.removeEventListener('visibilitychange', onReturn)
  }, [refresh])

  // Solo vale la última petición: una carga lenta anterior no pisa un resumen más reciente.
  const loadId = useRef(0)
  const loadImported = useCallback(async () => {
    if (!householdId || !userId) return
    const id = ++loadId.current
    const today = todayISO()
    const [activity, measurements, profiles] = await Promise.all([
      fetchDailyActivity(householdId, activitySince(today)),
      fetchMeasurements(householdId, userId),
      fetchProfiles(householdId),
    ])
    if (id !== loadId.current) return
    if (!activity.data || !measurements.data) {
      setImported(null)
      setImportedFailed(true)
      return
    }
    setImportedFailed(false)
    // La basal sale del mismo cálculo que el objetivo; sin perfil o sin medidas no se listan días descartados.
    const status = targetFor(profiles.data?.find((p) => p.userId === userId) ?? null, measurements.data, new Date())
    setImported(
      importedSummary(activity.data, measurements.data, userId, today, status.status === 'ready' ? status.target.bmrKcal : null),
    )
  }, [householdId, userId])

  const available = device?.availability === 'available'
  useEffect(() => {
    if (available) void loadImported()
  }, [available, loadImported])

  if (!householdId || !userId) return null

  const connected = isConnectedFor(local, userId)
  const last = connected ? local.last : null

  async function runSync() {
    if (!householdId || !userId) return
    setBusy('sync')
    setError(null)
    const { data, error: failed } = await syncHealth(platform, householdId, todayISO())
    if (data) {
      const next = { ...readHealthLocal(), last: data }
      writeHealthLocal(next)
      setLocal(next)
    } else {
      setError(failed.message)
    }
    setBusy(null)
    if (data) void loadImported()
  }

  function stopSync() {
    const next = { ...readHealthLocal(), connected: false }
    writeHealthLocal(next)
    setLocal(next)
  }

  async function connect() {
    if (!userId) return
    setBusy('connect')
    setError(null)
    const { data, error: failed } = await platform.requestAccess()
    if (!data) {
      setError(failed.message)
      setBusy(null)
      return
    }
    await refresh()
    if (data.length === 0) {
      setBusy(null)
      return
    }
    const next = { userId, connected: true, last: null }
    writeHealthLocal(next)
    setLocal(next)
    await runSync()
  }

  const missing = device ? HEALTH_METRICS.filter((metric) => !device.granted.includes(metric)) : []
  const kind =
    device === null
      ? 'loading'
      : device.availability !== 'available'
        ? device.availability
        : !connected || device.granted.length === 0
          ? 'prompt'
          : missing.length > 0
            ? 'partial'
            : 'connected'

  const status: keyof typeof STATUS_TEXT = kind === 'connected' ? 'connected' : kind === 'partial' ? 'partial' : 'disconnected'
  const onDevice = kind === 'connected' || kind === 'partial'
  const lastDay = last ? todayOf(last.at) : null
  const statusColor =
    status === 'connected' ? 'text-primary' : status === 'partial' ? 'text-warning-foreground' : 'text-muted-foreground'

  return (
    <>
      <BackLink to={back.to} label={back.label} />
      <PageHeader title="Salud" subtitle="Peso, grasa y actividad desde tu móvil." />
      {kind === 'loading' && <HealthSkeleton />}
      {kind !== 'loading' && (
        <div className="flex flex-col gap-2">
          <Card>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Health Connect</CardTitle>
              <span className={`flex items-center gap-1.5 text-label font-[650] ${statusColor}`}>
                <HeartPulse className="size-4" strokeWidth={1.9} aria-hidden />
                {STATUS_TEXT[status]}
              </span>
            </div>
            {kind === 'web' && <CardDescription>{WEB_TEXT}</CardDescription>}
            {kind === 'unavailable' && (
              <>
                <CardDescription>{UNAVAILABLE_TEXT}</CardDescription>
                <Button type="button" variant="outline" onClick={() => void platform.openSettings()}>
                  Abrir Health Connect
                </Button>
              </>
            )}
            {kind === 'prompt' && (
              <>
                <CardDescription>{PROMPT_TEXT}</CardDescription>
                <Button type="button" onClick={() => void connect()} disabled={busy !== null}>
                  {busy === 'connect' ? 'Conectando…' : 'Conectar'}
                </Button>
              </>
            )}
            {kind === 'partial' && (
              <div className="flex flex-col gap-1 rounded-card bg-warning-soft px-3 py-2.5 text-[13.5px] text-warning-foreground">
                <p>
                  {PARTIAL_TEXT} {missing.map((metric) => METRIC_LABEL[metric]).join(', ')}.
                </p>
                {missing.map((metric) => (
                  <p key={metric}>{MISSING_EFFECT[metric]}</p>
                ))}
              </div>
            )}
            {onDevice && (
              <>
                <p aria-live="polite" className="text-body text-muted-foreground tabular-nums">
                  {last && lastDay
                    ? `Última vez: ${lastDay === todayISO() ? 'hoy' : formatDayRecent(lastDay, todayISO())}, ${hourOf(last.at)}. ${summaryText(last)}`
                    : 'Aún no se ha sincronizado.'}
                </p>
                <Button type="button" onClick={() => void runSync()} disabled={busy !== null}>
                  {busy === 'sync' ? 'Sincronizando…' : 'Sincronizar ahora'}
                </Button>
                {kind === 'partial' ? (
                  <Button type="button" variant="outline" onClick={() => void connect()} disabled={busy !== null}>
                    Conceder permisos
                  </Button>
                ) : (
                  <Button type="button" variant="outline" onClick={() => void platform.openSettings()}>
                    Permisos de Health Connect
                  </Button>
                )}
                <Button type="button" variant="outline" onClick={stopSync}>
                  {STOP_SYNC_LABEL}
                </Button>
                <p className="text-label font-normal text-muted-foreground">{STOP_SYNC_NOTE}</p>
                <p className="border-t border-border pt-3 text-body text-muted-foreground">{PROFILE_NOTE}</p>
                <Button asChild variant="outline">
                  <Link to={profilePath(userId)} state={backFrom(ROUTES.health, 'Salud')}>Ir a mi perfil</Link>
                </Button>
              </>
            )}
            {error && (
              <p role="alert" className="flex items-start gap-1.5 text-body text-destructive">
                <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
                {error}
              </p>
            )}
            <PrivacyRow web={kind === 'web'} onOpen={() => void platform.showPrivacyPolicy()} />
          </Card>
          {onDevice && imported && <HealthImportedCard summary={imported} today={todayISO()} />}
          {onDevice && importedFailed && (
            <p role="alert" className="text-body text-destructive">
              {IMPORTED_FAILED_TEXT}
            </p>
          )}
        </div>
      )}
    </>
  )
}

const ROW_CLASS =
  'flex min-h-12 w-full items-center gap-3 rounded-inner text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring'

// Enlace secundario con zona táctil ≥ 44 px (como LinkRow, pero abre la política en la web o en el plugin).
function PrivacyRow({ web, onOpen }: { web: boolean; onOpen: () => void }) {
  const content = (
    <>
      <ShieldCheck className="size-5 text-muted-foreground" strokeWidth={1.9} aria-hidden />
      <span className="flex-1 text-body font-[650]">Política de privacidad</span>
      <ChevronRight className="size-5 text-muted-foreground" strokeWidth={1.9} aria-hidden />
    </>
  )
  return web ? (
    <a href={PRIVACY_PATH} className={ROW_CLASS}>
      {content}
    </a>
  ) : (
    <button type="button" onClick={onOpen} className={ROW_CLASS}>
      {content}
    </button>
  )
}

// Día local de un instante ISO (para «Última vez»).
const todayOf = (iso: string): string => todayISO(new Date(iso))
