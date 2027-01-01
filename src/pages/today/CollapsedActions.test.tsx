import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConfirmInput, MealConfirmation, MealLog } from '@/lib/mealLogs'
import { DEFAULT_MEAL_TIMES } from '@/lib/mealSchedule'
import { DEFAULT_NOTIFICATION_SETTINGS } from '@/lib/notifications'
import type { DayData } from '@/lib/today'
import { DAY, dayData } from '@/test/dayData'
import { option } from '@/test/dayFixtures'
import { TodayPage } from '../TodayPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchDayData: vi.fn(),
  confirmMeal: vi.fn(),
  savePlan: vi.fn(),
  setPersonChoices: vi.fn(),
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
vi.mock('@/lib/plan', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/plan')>()),
  savePlan: mocks.savePlan,
  setPersonChoices: mocks.setPersonChoices,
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
}))

const MINE = `/?dia=${DAY}`
const HOUSE = `/?dia=${DAY}&vista=casa`

function setup(path = MINE, data: DayData = dayData()) {
  mocks.fetchDayData.mockResolvedValue({ data, error: null })
  const router = createMemoryRouter([{ path: '/', element: <TodayPage /> }], { initialEntries: [path] })
  render(<RouterProvider router={router} />)
}

// La tarjeta del almuerzo (14:30), plegada.
async function lunch() {
  const card = (await screen.findByText('Almuerzo · 14:30')).closest('article') as HTMLElement
  return { card, view: within(card) }
}

async function breakfast() {
  const card = (await screen.findByText('Desayuno · 8:00')).closest('article') as HTMLElement
  return { card, view: within(card) }
}

const log = (userId: string, extra: Partial<MealLog> = {}): MealLog => ({
  userId,
  status: 'eaten',
  awaySize: null,
  macros: { kcal: 500, protein: 40, carbs: 50, fat: 15 },
  ...extra,
})

const confirmed = (...logs: MealLog[]): MealConfirmation[] => [{ date: DAY, meal: 'lunch', missing: [], logs }]

function withTwoBreakfasts(): DayData {
  const base = dayData()
  const diet = base.dietsById.get('d1')!
  const slot = diet.slots.find((item) => item.meal === 'breakfast')!
  const options = [slot.options[0], option('Tostadas con huevo', [])]
  const two = { ...diet, slots: diet.slots.map((item) => (item === slot ? { ...slot, options, allOptions: options } : item)) }
  return dayData({ diets: [two], dietsById: new Map([[two.id, two]]) })
}

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset())
  localStorage.clear()
  sessionStorage.clear()
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    session: { user: { id: 'u1' } },
    membership: { householdId: 'h1', householdName: 'Casa', role: 'viewer', displayName: 'x' },
  })
  mocks.confirmMeal.mockResolvedValue({ data: [], error: null })
  mocks.savePlan.mockResolvedValue({ data: null, error: null })
  mocks.setPersonChoices.mockResolvedValue({ data: null, error: null })
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-04T10:00:00'))
})
afterEach(() => vi.useRealTimers())

describe('acciones de la tarjeta plegada (issue 124)', () => {
  it('en «Mi día» ofrece las fichas, con «Otra cosa» donde no hay rotación «Cambiar»', async () => {
    setup()
    const { view } = await lunch()
    const actions = within(view.getByRole('group', { name: 'Acciones de almuerzo' }))

    expect(actions.getByRole('link', { name: 'He comido esto' })).toHaveTextContent('Comido')
    expect(actions.getByRole('link', { name: 'He comido esto' })).toHaveAttribute('href', `/comida/${DAY}/lunch?para=yo`)
    expect(actions.getByRole('link', { name: 'Fuera' })).toHaveAttribute('href', `/comida/${DAY}/lunch?como=fuera&para=yo`)
    expect(actions.getByRole('button', { name: 'Saltada' })).toBeInTheDocument()
    expect(actions.getByRole('link', { name: 'Otra cosa' })).toHaveAttribute('href', `/comida/${DAY}/lunch?como=otra&para=yo`)
    expect(view.queryByRole('button', { name: /^Cambiar/ })).not.toBeInTheDocument()
  })

  it('«Saltada» confirma al instante, con «Deshacer» en el aviso', async () => {
    setup()
    const { view } = await lunch()

    await userEvent.click(view.getByRole('button', { name: 'Saltada' }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(1))
    expect((mocks.confirmMeal.mock.calls[0][1] as ConfirmInput).logs.map((item) => [item.userId, item.status])).toEqual([['u1', 'skipped']])
    expect(await screen.findByText('Apuntado que te has saltado el almuerzo.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Deshacer' })).toBeInTheDocument()
  })

  it('un fallo al saltarla se dice en la tarjeta', async () => {
    mocks.confirmMeal.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
    setup()
    const { view } = await lunch()

    await userEvent.click(view.getByRole('button', { name: 'Saltada' }))

    expect(await view.findByRole('alert')).toHaveTextContent('No se ha podido guardar.')
  })

  it('al desplegar no se repiten: quedan las de siempre', async () => {
    setup()
    const { card, view } = await lunch()

    await userEvent.click(card.querySelector<HTMLElement>('button[aria-expanded="false"]')!)

    expect(view.queryByRole('group', { name: 'Acciones de almuerzo' })).not.toBeInTheDocument()
    expect(view.getAllByRole('link', { name: 'He comido esto' })).toHaveLength(1)
    expect(view.getAllByRole('button', { name: 'Saltada' })).toHaveLength(1)
  })

  it('en «Casa» sin confirmar habla en plural y confirma la comida de la casa', async () => {
    setup(HOUSE)
    const { view } = await lunch()

    expect(view.getByRole('link', { name: 'Hemos comido esto' })).toHaveAttribute('href', `/comida/${DAY}/lunch`)
    expect(view.queryByText(/ha confirmado/)).not.toBeInTheDocument()
  })

  it('en «Casa» con una persona confirmada lo dice y solo pide lo de la otra', async () => {
    setup(HOUSE, dayData({ confirmations: confirmed(log('u1')) }))
    const { view } = await lunch()

    expect(view.getAllByRole('listitem').map((row) => row.textContent?.replaceAll('\u00a0', ' '))).toEqual([
      expect.stringContaining('Daniel · comió'),
      expect.stringContaining('Laura · pendiente'),
    ])
    expect(view.getByRole('link', { name: 'Confirmar lo de Laura' })).toHaveAttribute('href', `/comida/${DAY}/lunch?para=u2`)
    expect(view.queryByRole('button', { name: 'Saltada' })).not.toBeInTheDocument()
  })

  it('lo que se resolvió solo no cuenta como confirmado por la persona', async () => {
    setup(HOUSE, dayData({ confirmations: confirmed(log('u1', { status: 'away', auto: true })) }))
    const { view } = await lunch()

    expect(view.getByRole('link', { name: 'Confirmar lo de Laura' })).toBeInTheDocument()
    expect(view.queryByText(/ha confirmado/)).not.toBeInTheDocument()
  })

  it('en «Mi día», que confirme la otra persona no quita mis fichas', async () => {
    setup(MINE, dayData({ confirmations: confirmed(log('u2')) }))
    const { view } = await lunch()

    expect(view.getByRole('link', { name: 'He comido esto' })).toBeInTheDocument()
    expect(view.queryByText(/ha confirmado/)).not.toBeInTheDocument()
  })

  it.each([
    ['confirmada', dayData({ confirmations: confirmed(log('u1'), log('u2')) })],
    ['en un día sin plan', dayData({ plan: { choices: [], personChoices: [], away: [{ date: DAY, meal: 'breakfast', userId: 'u2' }, { date: DAY, meal: 'lunch', userId: 'u2' }, { date: DAY, meal: 'snack', userId: 'u2' }, { date: DAY, meal: 'dinner', userId: 'u2' }], batches: [] } })],
  ])('en «Casa», %s, no hay acciones', async (_, data) => {
    setup(HOUSE, data)
    const { view } = await lunch()

    expect(view.queryByRole('group', { name: /^Acciones/ })).not.toBeInTheDocument()
    expect(view.queryByRole('link', { name: /comido|^Confirmar/ })).not.toBeInTheDocument()
  })

  it('con rotación, «Cambiar» es la segunda ficha y abre las opciones bajo la cabecera', async () => {
    setup(MINE, withTwoBreakfasts())
    const { view } = await breakfast()
    const actions = view.getByRole('group', { name: 'Acciones de desayuno' })
    expect([...actions.children].map((item) => item.textContent)).toEqual(['Comido', 'Cambiar', 'Fuera', 'Saltada'])

    const change = view.getByRole('button', { name: 'Cambiar desayuno' })
    await userEvent.click(change)
    expect(change).toHaveAttribute('aria-expanded', 'true')
    const options = within(view.getByRole('group', { name: 'Desayuno de hoy' }))
    await userEvent.click(options.getByRole('button', { pressed: false }))

    await waitFor(() => expect(mocks.setPersonChoices).toHaveBeenCalledTimes(1))
  })

  it('aún sin hora de confirmar, solo «Cambiar desayuno»', async () => {
    vi.setSystemTime(new Date('2026-11-02T10:00:00'))
    setup(MINE, withTwoBreakfasts())
    const { view } = await breakfast()
    // La primera comida nace desplegada: se pliega.
    const fold = view.queryByRole('button', { name: /^Plegar/ })
    if (fold) await userEvent.click(fold)

    expect(view.getByRole('button', { name: 'Cambiar desayuno' })).toHaveTextContent('Cambiar desayuno')
    expect(view.queryByRole('group', { name: /^Acciones/ })).not.toBeInTheDocument()
    expect(view.queryByRole('link', { name: /comido/ })).not.toBeInTheDocument()
  })
})
