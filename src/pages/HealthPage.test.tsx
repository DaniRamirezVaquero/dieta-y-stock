import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HEALTH_STORAGE_KEY } from '@/lib/healthSync'
import { HEALTH_METRICS, type HealthMetric, type HealthPlatform } from '@/platform/health'
import {
  CONNECTED_TEXT,
  HealthPage,
  IMPORTED_FAILED_TEXT,
  MISSING_EFFECT,
  PARTIAL_TEXT,
  PROFILE_NOTE,
  STATUS_TEXT,
  STOP_SYNC_LABEL,
  STOP_SYNC_NOTE,
  PRIVACY_PATH,
  PROMPT_TEXT,
  UNAVAILABLE_TEXT,
  WEB_TEXT,
  summaryText,
} from './HealthPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  syncHealth: vi.fn(),
  fetchDailyActivity: vi.fn(),
  fetchMeasurements: vi.fn(),
  fetchProfiles: vi.fn(),
}))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/activity', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/activity')>()),
  fetchDailyActivity: mocks.fetchDailyActivity,
}))
vi.mock('@/lib/profiles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/profiles')>()),
  fetchMeasurements: mocks.fetchMeasurements,
  fetchProfiles: mocks.fetchProfiles,
}))
vi.mock('@/lib/healthSync', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/healthSync')>()),
  syncHealth: mocks.syncHealth,
}))

const signedIn = { status: 'signedIn', membership: { householdId: 'h1' }, session: { user: { id: 'u1' } } }
const SUMMARY = { measurements: 2, activityDays: 7, at: new Date(2026, 10, 13, 9, 41).toISOString() }

type Fake = HealthPlatform & Record<'requestAccess' | 'openSettings' | 'showPrivacyPolicy' | 'granted', ReturnType<typeof vi.fn>>

function fake(availability: 'web' | 'unavailable' | 'available', granted: HealthMetric[] = []): Fake {
  return {
    availability: vi.fn(async () => availability),
    granted: vi.fn(async () => granted),
    requestAccess: vi.fn(async () => ({ data: HEALTH_METRICS, error: null })),
    readSamples: vi.fn(),
    readDailyTotals: vi.fn(),
    openSettings: vi.fn(async () => {}),
    showPrivacyPolicy: vi.fn(async () => {}),
  } as unknown as Fake
}

function setup(platform: HealthPlatform) {
  render(
    <MemoryRouter>
      <HealthPage platform={platform} />
    </MemoryRouter>,
  )
}

function connect() {
  localStorage.setItem(HEALTH_STORAGE_KEY, JSON.stringify({ userId: 'u1', connected: true, last: SUMMARY }))
}

beforeEach(() => {
  mocks.useAuth.mockReturnValue(signedIn)
  mocks.syncHealth.mockReset()
  mocks.syncHealth.mockResolvedValue({ data: SUMMARY, error: null })
  mocks.fetchDailyActivity.mockReset()
  mocks.fetchDailyActivity.mockResolvedValue({ data: [], error: null })
  mocks.fetchMeasurements.mockReset()
  mocks.fetchMeasurements.mockResolvedValue({ data: [], error: null })
  mocks.fetchProfiles.mockReset()
  mocks.fetchProfiles.mockResolvedValue({ data: [], error: null })
  localStorage.clear()
})

describe('summaryText', () => {
  it('hace bien los plurales y dice «Todo al día» sin novedades', () => {
    expect(summaryText({ measurements: 1, activityDays: 1, at: '' })).toBe('Traídas 1 medida y 1 día de actividad.')
    expect(summaryText(SUMMARY)).toBe('Traídas 2 medidas y 7 días de actividad.')
    expect(summaryText({ measurements: 0, activityDays: 0, at: '' })).toBe('Todo al día.')
  })

  it('dice qué métricas no se pudieron leer', () => {
    expect(summaryText({ ...SUMMARY, failed: ['totalCalories', 'steps'] })).toBe(
      'Traídas 2 medidas y 7 días de actividad. No se ha podido leer: kcal totales, pasos.',
    )
  })
})

describe('HealthPage', () => {
  it('en la web explica que es de la app de Android y enlaza la política', async () => {
    setup(fake('web'))
    expect(await screen.findByText(WEB_TEXT)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Política de privacidad' })).toHaveAttribute('href', PRIVACY_PATH)
    expect(screen.queryByRole('button', { name: /Conectar/ })).not.toBeInTheDocument()
  })

  it('si Health Connect no está disponible, ofrece abrirlo', async () => {
    const platform = fake('unavailable')
    setup(platform)
    expect(await screen.findByText(UNAVAILABLE_TEXT)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Abrir Health Connect' }))
    expect(platform.openSettings).toHaveBeenCalled()
  })

  it('sin permisos ofrece conectar y no pide nada hasta pulsar', async () => {
    const platform = fake('available')
    setup(platform)
    expect(await screen.findByText(PROMPT_TEXT)).toBeInTheDocument()
    expect(platform.requestAccess).not.toHaveBeenCalled()
  })

  it('al conectar pide permisos, sincroniza y enseña el resumen', async () => {
    const platform = fake('available')
    platform.granted.mockResolvedValue(HEALTH_METRICS)
    setup(platform)
    await userEvent.click(await screen.findByRole('button', { name: 'Conectar' }))
    expect(platform.requestAccess).toHaveBeenCalled()
    expect(mocks.syncHealth).toHaveBeenCalledWith(platform, 'h1', expect.any(String))
    expect(await screen.findByText(CONNECTED_TEXT)).toBeInTheDocument()
    expect(screen.getByText(/Traídas 2 medidas y 7 días de actividad\./)).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(HEALTH_STORAGE_KEY) as string)).toMatchObject({ userId: 'u1', connected: true })
  })

  it('si el usuario no concede nada no sincroniza', async () => {
    const platform = fake('available')
    platform.requestAccess.mockResolvedValue({ data: [], error: null })
    setup(platform)
    await userEvent.click(await screen.findByRole('button', { name: 'Conectar' }))
    expect(mocks.syncHealth).not.toHaveBeenCalled()
    expect(screen.getByText(PROMPT_TEXT)).toBeInTheDocument()
  })

  it('si pedir permisos falla, lo dice', async () => {
    const platform = fake('available')
    platform.requestAccess.mockResolvedValue({ data: null, error: new Error('No hemos podido pedir los permisos') })
    setup(platform)
    await userEvent.click(await screen.findByRole('button', { name: 'Conectar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido pedir los permisos')
  })

  it('conectado enseña la última vez y sincroniza a mano', async () => {
    connect()
    setup(fake('available', HEALTH_METRICS))
    expect(await screen.findByText(CONNECTED_TEXT)).toBeInTheDocument()
    expect(screen.getByText(/Última vez: .*9:41/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Sincronizar ahora' }))
    expect(mocks.syncHealth).toHaveBeenCalledTimes(1)
  })

  it('un fallo al sincronizar se enseña como alerta', async () => {
    connect()
    mocks.syncHealth.mockResolvedValue({ data: null, error: new Error('No hemos podido sincronizar con Health Connect.') })
    setup(fake('available', HEALTH_METRICS))
    await userEvent.click(await screen.findByRole('button', { name: 'Sincronizar ahora' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido sincronizar')
  })

  it('con permisos parciales lista los que faltan y permite revisarlos', async () => {
    connect()
    const platform = fake('available', ['weight', 'steps'])
    setup(platform)
    expect(await screen.findByText(new RegExp(PARTIAL_TEXT))).toHaveTextContent('% de grasa, kcal activas, kcal totales')
    expect(screen.getByText(STATUS_TEXT.partial)).toBeInTheDocument()
    expect(screen.queryByText(CONNECTED_TEXT)).not.toBeInTheDocument()
    expect(screen.getByText(MISSING_EFFECT.calories)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Permisos de Health Connect' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Conceder permisos' }))
    expect(platform.requestAccess).toHaveBeenCalled()
  })

  it('sin conectar pone «Sin conectar» arriba de la tarjeta', async () => {
    setup(fake('available'))
    expect(await screen.findByText(STATUS_TEXT.disconnected)).toBeInTheDocument()
  })

  it('«Dejar de sincronizar» desconecta este móvil y vuelve a «Conectar»', async () => {
    connect()
    setup(fake('available', HEALTH_METRICS))
    expect(screen.queryByText(STOP_SYNC_NOTE)).not.toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: STOP_SYNC_LABEL }))
    expect(JSON.parse(localStorage.getItem(HEALTH_STORAGE_KEY) as string)).toMatchObject({ userId: 'u1', connected: false })
    expect(await screen.findByRole('button', { name: 'Conectar' })).toBeInTheDocument()
  })

  it('el resultado de la última sincronización va en una región aria-live', async () => {
    connect()
    setup(fake('available', HEALTH_METRICS))
    const text = await screen.findByText(/Última vez: .*9:41\. Traídas 2 medidas/)
    expect(text).toHaveAttribute('aria-live', 'polite')
  })

  it('abre los permisos y la política desde la app', async () => {
    connect()
    const platform = fake('available', HEALTH_METRICS)
    setup(platform)
    await userEvent.click(await screen.findByRole('button', { name: 'Permisos de Health Connect' }))
    await userEvent.click(screen.getByRole('button', { name: /Política de privacidad/ }))
    expect(platform.openSettings).toHaveBeenCalled()
    expect(platform.showPrivacyPolicy).toHaveBeenCalled()
  })

  it('enlaza al perfil propio y explica la casilla dentro de la tarjeta', async () => {
    connect()
    setup(fake('available', HEALTH_METRICS))
    expect(await screen.findByText(PROFILE_NOTE)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir a mi perfil' })).toHaveAttribute('href', '/mas/perfil/u1')
  })

  it('sin sesión no pinta nada', () => {
    mocks.useAuth.mockReturnValue({ status: 'signedOut' })
    const { container } = render(
      <MemoryRouter>
        <HealthPage platform={fake('web')} />
      </MemoryRouter>,
    )
    expect(container).toBeEmptyDOMElement()
  })
})

describe('HealthPage · lo importado', () => {
  it('con Health Connect conectado y sin datos, la tarjeta invita a sincronizar', async () => {
    connect()
    setup(fake('available', HEALTH_METRICS))
    expect(await screen.findByText('Lo importado')).toBeInTheDocument()
    expect(screen.getByText('Aún no hay datos de Health Connect. Sincroniza para traerlos.')).toBeInTheDocument()
  })

  it('muestra los días con datos que ya hay guardados', async () => {
    const today = new Date()
    const days = [1, 2, 3, 4, 5].map((back) => {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back)
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      return { userId: 'u1', day: iso, activeKcal: 600, totalKcal: 2255, steps: null }
    })
    mocks.fetchDailyActivity.mockResolvedValue({ data: days, error: null })
    connect()
    setup(fake('available', HEALTH_METRICS))
    expect(await screen.findByText('5 de 14')).toBeInTheDocument()
    expect(screen.getByText(/^2\.?255 kcal$/)).toBeInTheDocument()
  })

  it('si no se pueden leer los datos, avisa en vez de pintar la tarjeta', async () => {
    mocks.fetchDailyActivity.mockResolvedValue({ data: null, error: { message: 'x' } })
    connect()
    setup(fake('available', HEALTH_METRICS))
    expect(await screen.findByText(IMPORTED_FAILED_TEXT)).toBeInTheDocument()
    expect(screen.queryByText('Lo importado')).not.toBeInTheDocument()
  })

  it('no sale ni consulta nada en el navegador (sin Health Connect)', async () => {
    setup(fake('web'))
    expect(await screen.findByText(WEB_TEXT)).toBeInTheDocument()
    expect(screen.queryByText('Lo importado')).not.toBeInTheDocument()
    expect(mocks.fetchDailyActivity).not.toHaveBeenCalled()
  })

  it('si la recarga tras sincronizar falla, quita la tarjeta vieja y avisa', async () => {
    connect()
    setup(fake('available', HEALTH_METRICS))
    await screen.findByText('Lo importado')
    mocks.fetchDailyActivity.mockResolvedValue({ data: null, error: { message: 'x' } })
    await userEvent.click(screen.getByRole('button', { name: 'Sincronizar ahora' }))
    expect(await screen.findByText(IMPORTED_FAILED_TEXT)).toBeInTheDocument()
    expect(screen.queryByText('Lo importado')).not.toBeInTheDocument()
  })

  it('recarga lo importado tras sincronizar', async () => {
    connect()
    setup(fake('available', HEALTH_METRICS))
    await screen.findByText('Lo importado')
    const before = mocks.fetchDailyActivity.mock.calls.length
    await userEvent.click(screen.getByRole('button', { name: 'Sincronizar ahora' }))
    await screen.findByText('Lo importado')
    expect(mocks.fetchDailyActivity.mock.calls.length).toBeGreaterThan(before)
  })
})
