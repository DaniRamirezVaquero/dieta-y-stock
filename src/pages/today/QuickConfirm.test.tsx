import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { saveDraft, draftKey } from '@/lib/mealEstimateStore'
import { EMPTY_DRAFT } from '@/lib/mealEstimateDraft'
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
  ])('en %s guarda lo mismo que el formulario sin tocar, sin cambiar de pantalla', async (_, today, button, form) => {
    const fromForm = setup(form)
    await userEvent.click(await screen.findByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(1))
    fromForm.unmount()

    const { router } = setup(today)
    const card = await openLunch()
    await userEvent.click(card.getByRole('button', { name: button }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(2))
    expect(sentTo(1)).toEqual(sentTo(0))
    expect(router.state.location.pathname).toBe('/')
    expect(await screen.findByText('Apuntado lo del plan en el almuerzo.')).toBeInTheDocument()
  })

  it('«Deshacer» del aviso deshace lo de quien se ha apuntado', async () => {
    setup(`/?dia=${DAY}&vista=casa`)
    const card = await openLunch()
    await userEvent.click(card.getByRole('button', { name: 'Hemos comido esto' }))

    await userEvent.click(await screen.findByRole('button', { name: 'Deshacer' }))

    await waitFor(() => expect(mocks.undoMealConfirmation).toHaveBeenCalledTimes(2))
    expect(mocks.undoMealConfirmation).toHaveBeenNthCalledWith(1, 'h1', DAY, 'lunch', 'u1')
    expect(mocks.undoMealConfirmation).toHaveBeenNthCalledWith(2, 'h1', DAY, 'lunch', 'u2')
  })

  it('saltarse la comida es un toque: sin salidas del stock y con «Deshacer»', async () => {
    setup()
    const card = await openLunch()

    await userEvent.click(card.getByRole('button', { name: 'Me la he saltado' }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(1))
    expect(sentTo(0).logs.map((log) => [log.userId, log.status])).toEqual([['u1', 'skipped']])
    expect(sentTo(0).lines).toEqual([])
    expect(await screen.findByText('Apuntado que te has saltado el almuerzo.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Deshacer' })).toBeInTheDocument()
  })

  it('si no se puede guardar, lo dice en la tarjeta y deja reintentar', async () => {
    mocks.confirmMeal.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
    setup()
    const card = await openLunch()

    await userEvent.click(card.getByRole('button', { name: 'He comido esto' }))

    expect(await card.findByRole('alert')).toHaveTextContent('No se ha podido guardar.')
    expect(card.getByRole('button', { name: 'He comido esto' })).toBeEnabled()
    expect(screen.queryByText(/^Apuntado/)).not.toBeInTheDocument()
  })

  it('con lo de fuera a medio escribir no apunta lo del plan: lleva al formulario', async () => {
    saveDraft(draftKey('u1', DAY, 'lunch'), { ...EMPTY_DRAFT, text: 'una pizza' })
    const { router } = setup()
    const card = await openLunch()

    await userEvent.click(card.getByRole('button', { name: 'He comido esto' }))

    expect(router.state.location.pathname).toBe(`/comida/${DAY}/lunch`)
    expect(mocks.confirmMeal).not.toHaveBeenCalled()
  })

  it('«Revisar antes» abre el formulario', async () => {
    setup()
    const card = await openLunch()

    expect(card.getByRole('link', { name: 'Revisar antes' })).toHaveAttribute('href', `/comida/${DAY}/lunch?para=yo`)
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
