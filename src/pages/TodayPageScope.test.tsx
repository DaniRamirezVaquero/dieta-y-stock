import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DAY, DANIEL_PROFILE, dayData } from '@/test/dayData'
import { FOODS, foodItem, option } from '@/test/dayFixtures'
import { DEFAULT_MEAL_TIMES } from '@/lib/mealSchedule'
import type { MealLog } from '@/lib/mealLogs'
import { DEFAULT_NOTIFICATION_SETTINGS } from '@/lib/notifications'
import type { DayData } from '@/lib/today'
import { TodayPage } from './TodayPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchDayData: vi.fn(),
  fetchPendingMeals: vi.fn(),
  undoMealConfirmation: vi.fn(),
  fetchMealTimes: vi.fn(),
  fetchMealNeeds: vi.fn(),
  fetchNotificationSettings: vi.fn(),
  setPersonChoices: vi.fn(),
}))

vi.mock('@/lib/plan', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/plan')>()),
  setPersonChoices: mocks.setPersonChoices,
}))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/profiles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/profiles')>()),
  fetchMealTimes: mocks.fetchMealTimes,
}))
vi.mock('@/lib/today', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/today')>()),
  fetchDayData: mocks.fetchDayData,
}))
vi.mock('@/lib/mealNeedsSync', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/mealNeedsSync')>()),
  fetchMealNeeds: mocks.fetchMealNeeds,
}))
vi.mock('@/lib/notifications', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/notifications')>()),
  fetchNotificationSettings: mocks.fetchNotificationSettings,
}))
vi.mock('@/lib/pendingMeals', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/pendingMeals')>()),
  fetchPendingMeals: mocks.fetchPendingMeals,
}))
vi.mock('@/lib/mealLogs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/mealLogs')>()),
  undoMealConfirmation: mocks.undoMealConfirmation,
}))

const as = (userId: 'u1' | 'u2') =>
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    session: { user: { id: userId } },
    membership: { householdId: 'h1', householdName: 'Casa', role: 'viewer', displayName: 'x' },
  })

const log = (userId: string, extra: Partial<MealLog> = {}): MealLog => ({
  userId,
  status: 'eaten',
  awaySize: null,
  macros: { kcal: userId === 'u1' ? 640 : 500, protein: 40, carbs: 50, fat: 15 },
  ...extra,
})
const withDay = (extra: Partial<DayData> = {}) =>
  mocks.fetchDayData.mockResolvedValue({ data: dayData(extra), error: null })
const lunchConfirmed = (...logs: MealLog[]) => ({ confirmations: [{ date: DAY, meal: 'lunch' as const, missing: [], logs }] })
const lauraAway = { plan: { choices: [], personChoices: [], batches: [], away: [{ date: DAY, meal: 'lunch' as const, userId: 'u2' }] } }

function setup(search = `?dia=${DAY}`) {
  const router = createMemoryRouter([{ path: '/', element: <TodayPage /> }], { initialEntries: [`/${search}`] })
  render(<RouterProvider router={router} />)
  return router
}

const lunchCard = () => screen.getByText('Almuerzo · 14:30').closest('article') as HTMLElement
async function openLunch() {
  await screen.findByText('Almuerzo · 14:30')
  const toggle = lunchCard().querySelector<HTMLElement>('button[aria-expanded="false"]')
  if (toggle) await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(toggle)
  return within(lunchCard())
}
// El «⋯» de la tarjeta de comida: sus acciones (Cambiar, Deshacer) salen como elementos de menú.
function openMenu(card: ReturnType<typeof within>) {
  return click(card.getByRole('button', { name: /^Más acciones de/ }))
}
const click = (element: HTMLElement) => userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(element)
const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed')

describe('TodayPage · «Mi día · Casa»', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    // «Hoy» es el día siguiente a DAY: todo está ya en hora de confirmar.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-04T10:00:00'))
    as('u1')
    withDay()
    mocks.fetchMealTimes.mockResolvedValue({ data: DEFAULT_MEAL_TIMES, error: null })
    mocks.fetchPendingMeals.mockResolvedValue({ data: [], error: null })
    mocks.fetchMealNeeds.mockResolvedValue({ data: [], error: null })
    mocks.fetchNotificationSettings.mockResolvedValue({ data: DEFAULT_NOTIFICATION_SETTINGS, error: null })
    mocks.undoMealConfirmation.mockResolvedValue({ data: null, error: null })
  })
  afterEach(() => vi.useRealTimers())

  it('abre en «Mi día»: solo mis cantidades y mi confirmación', async () => {
    setup()
    const card = await openLunch()

    expect(pressed('Mi día')).toBe('true')
    expect(card.getByRole('group', { name: 'Daniel' })).toBeInTheDocument()
    expect(screen.queryByText('Laura')).not.toBeInTheDocument()
    expect(card.getByRole('link', { name: /^H(e|emos) comido esto$/ })).toHaveAttribute('href', `/comida/${DAY}/lunch?para=yo`)
    expect(card.getByRole('link', { name: 'Fuera' })).toHaveAttribute(
      'href',
      `/comida/${DAY}/lunch?como=fuera&para=yo`,
    )
  })

  it('al cambiar mi merienda, los envases abiertos son los de la nueva, aunque la otra persona siga con la anterior', async () => {
    const base = dayData()
    const diet = base.dietsById.get('d1')!
    const snack = diet.slots.find((item) => item.meal === 'snack')!
    const options = [option('Yogur solo', [foodItem(FOODS.yogur, 125)]), option('Pan solo', [foodItem(FOODS.pan, 60)])]
    const withTwo = { ...diet, slots: diet.slots.map((item) => (item === snack ? { ...snack, options, allOptions: options } : item)) }
    const opened = (food: (typeof FOODS)[keyof typeof FOODS]) => ({
      id: `s-${food.id}`, foodId: food.id, dishId: null, location: 'pantry' as const, openedOn: DAY, listWeek: null,
      createdAt: `${DAY}T08:00:00Z`, quantity: 500,
    })
    // Es ayer: de los abiertos solo quedan los que se estropean.
    const foods = Object.values(FOODS).map((food) => ({ ...food, openDays: 3 }))
    const data = (own: boolean) => ({
      foods,
      diets: [withTwo],
      dietsById: new Map([[withTwo.id, withTwo]]),
      stock: [opened(FOODS.yogur), opened(FOODS.pan)],
      plan: {
        choices: [{ date: DAY, meal: 'snack' as const, optionId: options[0].id }],
        personChoices: own ? [{ date: DAY, meal: 'snack' as const, userId: 'u1', optionId: options[1].id }] : [],
        away: [],
        batches: [],
      },
    })
    withDay(data(false))
    mocks.setPersonChoices.mockImplementation(async () => {
      withDay(data(true))
      return { data: null, error: null }
    })
    setup()

    const titles = await screen.findAllByText(/^Merienda ·/)
    const article = titles.map((node) => node.closest('article')).find(Boolean) as HTMLElement
    const card = within(article)
    const toggle = article.querySelector<HTMLElement>('button[aria-expanded="false"]')
    if (toggle) await click(toggle)
    expect(card.getByRole('link', { name: /Abierto: Yogur natural/ })).toBeInTheDocument()
    expect(card.queryByRole('link', { name: /Abierto: Pan integral/ })).not.toBeInTheDocument()

    await click(card.getByRole('button', { name: 'Cambiar merienda' }))
    await click(card.getByRole('button', { name: /^Pan solo/ }))

    expect(await card.findByRole('link', { name: /Abierto: Pan integral/ })).toBeInTheDocument()
    expect(card.queryByRole('link', { name: /Abierto: Yogur natural/ })).not.toBeInTheDocument()
  })

  it('cada móvil abre en lo suyo', async () => {
    as('u2')
    setup()
    const card = await openLunch()

    expect(card.getByRole('group', { name: 'Laura' })).toBeInTheDocument()
    expect(screen.queryByText('Daniel')).not.toBeInTheDocument()
  })

  it('la vista elegida por una persona no la hereda otra en el mismo móvil', async () => {
    localStorage.clear()
    localStorage.setItem('app:today:scope:u1', '"house"')
    as('u2')
    setup()
    await screen.findByText('Almuerzo · 14:30')

    expect(pressed('Mi día')).toBe('true')
  })

  it('un enlace ?vista=mia manda sobre «Casa» y se sigue en «Mi día» al quitarse de la dirección', async () => {
    localStorage.clear()
    localStorage.setItem('app:today:scope:u1', '"house"')
    const router = setup(`?dia=${DAY}&vista=mia`)
    await screen.findByText('Almuerzo · 14:30')
    expect(pressed('Mi día')).toBe('true')

    await act(() => router.navigate(`/?dia=${DAY}`))

    expect(pressed('Mi día')).toBe('true')
    expect(localStorage.getItem('app:today:scope:u1')).toBe('"mine"')
  })

  it('«Casa» enseña a los dos y lo deja en la dirección; «Mi día» la limpia', async () => {
    const router = setup()
    await screen.findByText('Almuerzo · 14:30')

    await click(screen.getByRole('button', { name: 'Casa' }))
    expect(router.state.location.search).toBe(`?dia=${DAY}&vista=casa`)
    const card = await openLunch()
    expect(card.getByText('Laura')).toBeInTheDocument()
    expect(card.getByRole('link', { name: /^H(e|emos) comido esto$/ })).toHaveAttribute('href', `/comida/${DAY}/lunch`)

    await click(screen.getByRole('button', { name: 'Mi día' }))
    expect(router.state.location.search).toBe(`?dia=${DAY}`)
  })

  it('con una sola persona en la casa no hay selector', async () => {
    withDay({ members: dayData().members.slice(0, 1) })
    setup()
    const card = await openLunch()

    expect(screen.queryByRole('button', { name: 'Mi día' })).not.toBeInTheDocument()
    expect(card.getByRole('link', { name: /^H(e|emos) comido esto$/ })).toHaveAttribute('href', `/comida/${DAY}/lunch`)
  })

  it('lo que confirma la otra persona no confirma lo mío', async () => {
    withDay(lunchConfirmed(log('u2')))
    setup()
    await screen.findByText('Almuerzo · 14:30')
    expect(lunchCard().querySelector('.lucide-circle-check')).toBeNull()
    const card = await openLunch()

    expect(card.getByRole('link', { name: 'He comido esto' })).toBeInTheDocument()
    expect(card.queryByRole('button', { name: /^Deshacer/ })).not.toBeInTheDocument()
    expect(card.queryByText(/Laura/)).not.toBeInTheDocument()
  })

  it('deshago lo mío y el aviso me habla a mí', async () => {
    withDay(lunchConfirmed(log('u1', { fromPot: true }), log('u2', { fromPot: true })))
    setup()
    const card = await openLunch()

    expect(card.getByText('Comí')).toBeInTheDocument()
    await openMenu(card)
    await click(card.getByRole('menuitem', { name: /^Deshacer/ }))
    expect(mocks.undoMealConfirmation).toHaveBeenCalledWith('h1', DAY, 'lunch', 'u1')
    expect(
      await screen.findByText('Deshecho lo tuyo. Vuelve al stock lo que salió solo por tu parte; lo compartido sigue fuera.'),
    ).toBeInTheDocument()
  })

  it('«Ahora» salta lo que yo ya confirmé, aunque a la otra persona le falte', async () => {
    vi.setSystemTime(new Date(`${DAY}T14:10:00`))
    withDay(lunchConfirmed(log('u1')))
    setup('')
    await screen.findByText('Almuerzo · 14:30')
    expect(document.querySelector('[aria-current="time"]')).not.toHaveTextContent('Almuerzo')

    await click(screen.getByRole('button', { name: 'Casa' }))
    expect(document.querySelector('[aria-current="time"]')).toHaveTextContent('Almuerzo')
  })

  it('el resumen de kcal es solo mío', async () => {
    withDay(lunchConfirmed(log('u1'), log('u2')))
    setup()
    await screen.findByText('Almuerzo · 14:30')

    expect(screen.getByText(/comido 640 \/ [\d.]+ kcal/)).toBeInTheDocument()
    expect(screen.queryByText(/comido 500 \//)).not.toBeInTheDocument()
  })

  it('sin perfil, «Mi día» lo dice', async () => {
    as('u2')
    withDay({ profiles: [DANIEL_PROFILE] })
    setup()
    const card = await openLunch()

    expect(card.getByRole('link', { name: 'Falta el perfil' })).toBeInTheDocument()
  })

  it('«Resolver el día» desde «Mi día» empieza conmigo', async () => {
    setup()
    const link = await screen.findByRole('link', { name: 'Resolver las comidas pendientes del día' })

    expect(link).toHaveAttribute('href', `/pendientes/varios-dias?desde=${DAY}&hasta=${DAY}&quien=yo`)
  })

  it('con todo lo mío hecho no ofrece resolver el día, aunque en «Casa» sí', async () => {
    withDay({
      confirmations: (['breakfast', 'lunch', 'snack', 'dinner'] as const).map((meal) => ({
        date: DAY,
        meal,
        missing: [],
        logs: [log('u1')],
      })),
    })
    setup()
    await screen.findByText('Almuerzo · 14:30')
    expect(screen.queryByRole('link', { name: 'Resolver las comidas pendientes del día' })).not.toBeInTheDocument()

    await click(screen.getByRole('button', { name: 'Casa' }))
    expect(screen.getByRole('link', { name: 'Resolver las comidas pendientes del día' })).toBeInTheDocument()
  })

  describe('apuntada sola (fase 32A)', () => {
    it('en «Mi día»: «Apuntada sola» con «Cambiar» a la edición y sin «Deshacer» ni «Editar»', async () => {
      withDay(lunchConfirmed(log('u1', { autoConfirmed: true })))
      setup()
      const card = await openLunch()

      expect(card.getByText(/apuntada sola/)).toBeInTheDocument()
      await openMenu(card)
      expect(card.getByRole('menuitem', { name: /Cambiar cómo fue/ })).toHaveAttribute(
        'href',
        `/comida/${DAY}/lunch?para=yo&editar=1`,
      )
      expect(card.queryByRole('menuitem', { name: /^Deshacer/ })).not.toBeInTheDocument()
      expect(card.queryByRole('menuitem', { name: /^Editar/ })).not.toBeInTheDocument()
    })

    it('en «Casa» con dos personas: cada una con su «Cambiar» a su edición', async () => {
      withDay(lunchConfirmed(log('u1', { autoConfirmed: true }), log('u2', { autoConfirmed: true })))
      setup(`?dia=${DAY}&vista=casa`)
      const card = await openLunch()

      await openMenu(card)
      expect(card.getByRole('menuitem', { name: 'Cambiar lo de Laura' })).toHaveAttribute(
        'href',
        `/comida/${DAY}/lunch?para=u2&editar=1`,
      )
      expect(card.queryByRole('menuitem', { name: /^Deshacer/ })).not.toBeInTheDocument()
    })
  })

  describe('fuera según el plan, persona a persona', () => {
    it('en «Casa», lo suyo sale resuelto con «Cambiar» solo para esa persona y se pide lo de la otra', async () => {
      withDay(lauraAway)
      setup(`?dia=${DAY}&vista=casa`)
      const card = await openLunch()

      expect(card.getByText(/estaba planificado/)).toBeInTheDocument()
      await openMenu(card)
      expect(card.getByRole('menuitem', { name: 'Cambiar lo de Laura' })).toHaveAttribute(
        'href',
        `/comida/${DAY}/lunch?para=u2`,
      )
      expect(card.queryByRole('menuitem', { name: /^Deshacer/ })).not.toBeInTheDocument()
      // Solo por Daniel: sin ?para el formulario guardaría de paso el «fuera» de Laura.
      expect(card.getByRole('link', { name: 'Confirmar lo de Daniel' })).toHaveAttribute(
        'href',
        `/comida/${DAY}/lunch?para=u1`,
      )
    })

    it('en su «Mi día» está resuelta, con «Cambiar»', async () => {
      as('u2')
      withDay(lauraAway)
      setup()
      const card = await openLunch()

      expect(card.getByText(/estaba planificado/)).toBeInTheDocument()
      await openMenu(card)
      expect(card.getByRole('menuitem', { name: /Cambiar cómo fue/ })).toHaveAttribute(
        'href',
        `/comida/${DAY}/lunch?como=fuera&para=yo`,
      )
      expect(card.queryByRole('link', { name: 'He comido esto' })).not.toBeInTheDocument()
      // Una sola vez: sin el panel de cantidades repitiendo «Come fuera».
      expect(card.queryByText('Come fuera')).not.toBeInTheDocument()
    })

    it('en el «Mi día» de quien come en casa sigue pendiente', async () => {
      withDay(lauraAway)
      setup()
      const card = await openLunch()

      expect(card.getByRole('link', { name: 'He comido esto' })).toBeInTheDocument()
      expect(card.queryByText(/estaba planificado/)).not.toBeInTheDocument()
    })

    it('deshacer lo confirmado no pregunta por lo compartido con quien solo estaba fuera', async () => {
      withDay({ ...lauraAway, ...lunchConfirmed(log('u1', { fromPot: true })) })
      setup(`?dia=${DAY}&vista=casa`)
      const card = await openLunch()

      await openMenu(card)
      await click(card.getByRole('menuitem', { name: 'Deshacer lo de Daniel' }))
      expect(await screen.findByText('Confirmación deshecha. Lo que salió vuelve al stock.')).toBeInTheDocument()
    })
  })
})
