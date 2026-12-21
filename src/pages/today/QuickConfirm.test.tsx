import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_MEAL_TIMES } from '@/lib/mealSchedule'
import { DEFAULT_NOTIFICATION_SETTINGS } from '@/lib/notifications'
import type { ConfirmInput } from '@/lib/mealLogs'
import { DAY, dayData } from '@/test/dayData'
import { TodayPage } from '../TodayPage'
import { ConfirmMealPage } from './ConfirmMealPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchDayData: vi.fn(),
  confirmMeal: vi.fn(),
  undoMealConfirmation: vi.fn(),
}))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/profiles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/profiles')>()),
  fetchMealTimes: vi.fn(async () => ({ data: DEFAULT_MEAL_TIMES, error: null })),
}))
vi.mock('@/lib/today', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/today')>()),
  fetchDayData: mocks.fetchDayData,
}))
vi.mock('@/lib/mealNeedsSync', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/mealNeedsSync')>()),
  fetchMealNeeds: vi.fn(async () => ({ data: [], error: null })),
}))
vi.mock('@/lib/notifications', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/notifications')>()),
  fetchNotificationSettings: vi.fn(async () => ({ data: DEFAULT_NOTIFICATION_SETTINGS, error: null })),
}))
vi.mock('@/lib/pendingMeals', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/pendingMeals')>()),
  fetchPendingMeals: vi.fn(async () => ({ data: [], error: null })),
}))
vi.mock('@/lib/mealLogs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/mealLogs')>()),
  confirmMeal: mocks.confirmMeal,
  undoMealConfirmation: mocks.undoMealConfirmation,
}))

function setup(path = `/?dia=${DAY}`) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <TodayPage /> },
      { path: '/comida/:date/:meal', element: <ConfirmMealPage /> },
    ],
    { initialEntries: [path] },
  )
  const view = render(<RouterProvider router={router} />)
  return { router, ...view }
}

async function openLunch() {
  const label = await screen.findByText('Almuerzo · 14:30')
  const card = label.closest('article') as HTMLElement
  const toggle = card.querySelector<HTMLElement>('button[aria-expanded="false"]')
  if (toggle) await userEvent.click(toggle)
  return within(card)
}

const sentTo = (call: number) => mocks.confirmMeal.mock.calls[call][1] as ConfirmInput

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset())
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    session: { user: { id: 'u1' } },
    membership: { householdId: 'h1', householdName: 'Casa', role: 'viewer', displayName: 'x' },
  })
  mocks.fetchDayData.mockResolvedValue({ data: dayData(), error: null })
  mocks.confirmMeal.mockResolvedValue({ data: [], error: null })
  mocks.undoMealConfirmation.mockResolvedValue({ data: null, error: null })
})

describe('Confirmar desde la tarjeta de «Hoy»', () => {
  // La fecha de los datos ya ha pasado respecto a hoy solo si el reloj va después: se fija con `now` del sistema.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-04T10:00:00'))
    return () => vi.useRealTimers()
  })

  it.each([
    ['«Mi día»', `/?dia=${DAY}`, 'He comido esto', `/comida/${DAY}/lunch?para=yo`],
    ['«Casa»', `/?dia=${DAY}&vista=casa`, 'Hemos comido esto', `/comida/${DAY}/lunch`],
  ])('en %s «%s» abre la revisión sin apuntar nada', async (_, today, button, form) => {
    const { router } = setup(today)
    const card = await openLunch()

    await userEvent.click(card.getByRole('link', { name: button }))

    expect(router.state.location.pathname + router.state.location.search).toBe(form)
    expect(mocks.confirmMeal).not.toHaveBeenCalled()
  })

  it('ya no hay enlace «Revisar antes»: lo habitual es la revisión', async () => {
    setup()
    const card = await openLunch()

    expect(card.queryByRole('link', { name: 'Revisar antes' })).not.toBeInTheDocument()
  })

  it('saltarse la comida es un toque: sin salidas del stock y con «Deshacer»', async () => {
    setup()
    const card = await openLunch()

    await userEvent.click(card.getByRole('button', { name: 'Saltada' }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(1))
    expect(sentTo(0).logs.map((log) => [log.userId, log.status])).toEqual([['u1', 'skipped']])
    expect(sentTo(0).lines).toEqual([])
    expect(await screen.findByText('Apuntado que te has saltado el almuerzo.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Deshacer' })).toBeInTheDocument()
  })



})

describe('día sin plan (mejora 104)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-04T10:00:00'))
    const away = (['breakfast', 'lunch', 'snack', 'dinner'] as const).map((meal) => ({ date: DAY, meal, userId: 'u1' }))
    mocks.fetchDayData.mockResolvedValue({
      data: dayData({ plan: { choices: [], personChoices: [], away, batches: [] } }),
      error: null,
    })
    return () => vi.useRealTimers()
  })

  it('«Me la salté» apunta saltada, no fuera, sin salidas del stock', async () => {
    setup()
    const card = await openLunch()

    await userEvent.click(card.getByRole('button', { name: 'Me la salté' }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(1))
    expect(sentTo(0).logs.map((log) => [log.userId, log.status])).toEqual([['u1', 'skipped']])
    expect(sentTo(0).lines).toEqual([])
    expect(await screen.findByText('Apuntado que te has saltado el almuerzo.')).toBeInTheDocument()
  })

  it('«Comí otra cosa» abre el formulario en «Otra cosa», sin apuntar nada al abrir', async () => {
    const { router } = setup()
    const card = await openLunch()

    await userEvent.click(card.getByRole('link', { name: 'Comí otra cosa' }))

    expect(router.state.location.pathname + router.state.location.search).toBe(`/comida/${DAY}/lunch?como=otra&para=yo`)
    expect(await screen.findByRole('button', { name: 'Otra cosa' })).toHaveAttribute('aria-pressed', 'true')
    expect(mocks.confirmMeal).not.toHaveBeenCalled()
  })

  it('«Al final comí lo del plan» abre el formulario en «Comí» y confirma lo del plan descontando stock', async () => {
    const { router } = setup()
    const card = await openLunch()

    await userEvent.click(card.getByRole('link', { name: 'Al final comí lo del plan' }))

    expect(router.state.location.pathname + router.state.location.search).toBe(`/comida/${DAY}/lunch?como=plan&para=yo`)
    expect(await screen.findByRole('button', { name: 'Comí' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(1))
    expect(sentTo(0).logs.map((log) => [log.userId, log.status])).toEqual([['u1', 'eaten']])
    expect(sentTo(0).logs[0].macros?.kcal).toBeGreaterThan(0)
    expect(sentTo(0).lines.length).toBeGreaterThan(0)
  })
})

describe('«Mi día / Casa» entre aperturas', () => {
  it('recuerda la última elección aunque se abra la app de nuevo', async () => {
    const first = setup('/')
    await userEvent.click(await screen.findByRole('button', { name: 'Casa' }))
    first.unmount()
    sessionStorage.clear()

    setup('/')

    expect(await screen.findByRole('button', { name: 'Casa' })).toHaveAttribute('aria-pressed', 'true')
  })
})
