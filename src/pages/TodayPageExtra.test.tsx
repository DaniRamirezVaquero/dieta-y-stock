import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExtraMeal, ExtraMealPerson } from '@/lib/extraMeals'
import { DEFAULT_MEAL_TIMES } from '@/lib/mealSchedule'
import { DEFAULT_NOTIFICATION_SETTINGS } from '@/lib/notifications'
import { dayData } from '@/test/dayData'
import { FOODS } from '@/test/dayFixtures'
import { TodayPage } from './TodayPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchDayData: vi.fn(),
  fetchPendingMeals: vi.fn(),
  fetchMealTimes: vi.fn(),
  fetchMealNeeds: vi.fn(),
  fetchNotificationSettings: vi.fn(),
  confirmExtraMeal: vi.fn(),
  undoExtraMeal: vi.fn(),
  deleteExtraMeal: vi.fn(),
}))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
// Las puntuales de estas pruebas disparan la propuesta de aligerar, que repite las horas: se prueba en TodayPageCompensation.
vi.mock('./today/useCompensation', () => ({ useCompensation: () => null }))
vi.mock('@/lib/profiles', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/profiles')>()), fetchMealTimes: mocks.fetchMealTimes }))
vi.mock('@/lib/today', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/today')>()), fetchDayData: mocks.fetchDayData }))
vi.mock('@/lib/mealNeedsSync', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/mealNeedsSync')>()), fetchMealNeeds: mocks.fetchMealNeeds }))
vi.mock('@/lib/notifications', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/notifications')>()),
  fetchNotificationSettings: mocks.fetchNotificationSettings,
}))
vi.mock('@/lib/pendingMeals', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/pendingMeals')>()), fetchPendingMeals: mocks.fetchPendingMeals }))
vi.mock('@/lib/extraMealsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/extraMealsApi')>()),
  confirmExtraMeal: mocks.confirmExtraMeal,
  undoExtraMeal: mocks.undoExtraMeal,
  deleteExtraMeal: mocks.deleteExtraMeal,
}))

// «Hoy» es 4 de noviembre a las 10:00; el 5 es futuro y el 3, pasado.
const TODAY = '2026-11-04'
const FUTURE = '2026-11-05'

const foods = (userId: string, confirmedAt: string | null = null): ExtraMealPerson => ({
  userId,
  source: 'foods',
  items: [{ foodId: FOODS.pollo.id, grams: 150 }],
  macros: { kcal: 165, protein: 31, carbs: 0, fat: 3.6 },
  estimate: null,
  missing: [],
  confirmedAt,
})
const estimate = (userId: string, confirmedAt: string | null = null): ExtraMealPerson => ({
  userId,
  source: 'estimate',
  items: [],
  macros: { kcal: 640, protein: 14, carbs: 62, fat: 36 },
  estimate: { text: 'Un cruasán a la plancha y un café con leche grande', source: 'google' },
  missing: [],
  confirmedAt,
})
const extra = (id: string, people: ExtraMealPerson[], more: Partial<ExtraMeal> = {}): ExtraMeal => ({
  id,
  date: TODAY,
  time: '16:00',
  name: 'Merienda de cumpleaños',
  away: false,
  createdBy: 'u1',
  people,
  ...more,
})

const as = (userId: 'u1' | 'u2') =>
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    session: { user: { id: userId } },
    membership: { householdId: 'h1', householdName: 'Casa', role: 'viewer', displayName: 'x' },
  })
const withExtras = (extraMeals: ExtraMeal[]) => mocks.fetchDayData.mockResolvedValue({ data: dayData({ extraMeals }), error: null })

function setup(search = `?dia=${TODAY}`) {
  const router = createMemoryRouter([{ path: '/', element: <TodayPage /> }], { initialEntries: [`/${search}`] })
  render(<RouterProvider router={router} />)
  return router
}

const card = (id: string) => document.querySelector<HTMLElement>(`[data-extra-meal="${id}"]`) as HTMLElement
const menu = (within_: ReturnType<typeof within>) => userEvent.click(within_.getByRole('button', { name: 'Más acciones de esta comida' }))

describe('TodayPage · comida puntual', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => {
      mock.mockReset()
    })
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${TODAY}T10:00:00`))
    as('u1')
    mocks.fetchMealTimes.mockResolvedValue({ data: DEFAULT_MEAL_TIMES, error: null })
    mocks.fetchPendingMeals.mockResolvedValue({ data: [], error: null })
    mocks.fetchMealNeeds.mockResolvedValue({ data: [], error: null })
    mocks.fetchNotificationSettings.mockResolvedValue({ data: DEFAULT_NOTIFICATION_SETTINGS, error: null })
    mocks.confirmExtraMeal.mockResolvedValue({ data: [], error: null })
    mocks.undoExtraMeal.mockResolvedValue({ data: null, error: null })
    mocks.deleteExtraMeal.mockResolvedValue({ data: null, error: null })
    withExtras([])
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('«Añadir comida» va al final de la lista y conserva el día y la vista', async () => {
    setup(`?dia=${TODAY}&vista=casa`)
    const add = await screen.findByRole('link', { name: 'Añadir comida' })
    expect(add).toHaveAttribute('href', `/comida-puntual?fecha=${TODAY}&vista=casa`)
    const last = [...document.querySelectorAll('article')].at(-1) as HTMLElement
    expect(last.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('en «Mi día» el enlace no lleva vista', async () => {
    setup(`?dia=${TODAY}&vista=casa`)
    await screen.findByRole('link', { name: 'Añadir comida' })
    await userEvent.click(screen.getByRole('button', { name: 'Mi día' }))
    expect(screen.getByRole('link', { name: 'Añadir comida' })).toHaveAttribute('href', `/comida-puntual?fecha=${TODAY}`)
  })

  it('la puntual se coloca por su hora entre la comida y la merienda', async () => {
    withExtras([extra('e1', [foods('u1')])])
    setup()
    await screen.findByText('Almuerzo · 14:30')
    const order = [...document.querySelectorAll('article')].map((article) => article.textContent ?? '')
    const at = (text: string) => order.findIndex((value) => value.includes(text))
    expect(at('Almuerzo')).toBeLessThan(at('Merienda de cumpleaños'))
    expect(at('Merienda de cumpleaños')).toBeLessThan(at('Merienda · 18:00'))
    expect(within(card('e1')).getByText(/^Puntual · /)).toBeInTheDocument()
  })

  it('«Fuera» es la fila de su persona', async () => {
    withExtras([extra('e1', [estimate('u1')], { away: true })])
    setup()
    await screen.findByText('Almuerzo · 14:30')
    expect(within(card('e1')).getByRole('listitem')).toHaveTextContent('Como fuera')
  })

  it('en «Mi día» no sale la puntual de otra persona; en «Casa», sí, con su única fila', async () => {
    withExtras([extra('e1', [foods('u2')], { name: 'Algo de Laura' })])
    setup()
    await screen.findByText('Almuerzo · 14:30')
    expect(screen.queryByText('Algo de Laura')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Casa' }))
    expect(await screen.findByText('Algo de Laura')).toBeInTheDocument()
    expect(within(card('e1')).getByRole('listitem')).toHaveTextContent('Laura')
  })

  it('pendiente: se despliega con lo que lleva y «He comido esto» la confirma y recarga el día', async () => {
    withExtras([extra('e1', [foods('u1')])])
    setup()
    await screen.findByText('Almuerzo · 14:30')
    const one = within(card('e1'))
    await userEvent.click(one.getByRole('button', { name: /Merienda de cumpleaños/ }))

    expect(one.getByText('Pechuga de pollo')).toBeInTheDocument()
    expect(one.getByText('Sale del stock al confirmar.')).toBeInTheDocument()
    expect(one.queryByText(/Comí otra cosa|Comí fuera/)).not.toBeInTheDocument()
    await userEvent.click(one.getByRole('button', { name: 'He comido esto' }))

    expect(mocks.confirmExtraMeal).toHaveBeenCalledWith('h1', 'e1', 'u1')
    await waitFor(() => expect(mocks.fetchDayData).toHaveBeenCalledTimes(2))
  })

  it('estimada: enseña lo escrito y que no sale nada del stock', async () => {
    withExtras([extra('e1', [estimate('u1')], { name: null })])
    setup()
    await screen.findByText('Almuerzo · 14:30')
    const one = within(card('e1'))
    await userEvent.click(one.getByRole('button', { name: /Un cruasán/ }))
    expect(one.getAllByText(/Un cruasán a la plancha/).length).toBeGreaterThan(0)
    expect(one.getByText(/≈ 640 kcal estimadas/)).toBeInTheDocument()
    expect(one.getByText('Estimado: no sale nada del stock.')).toBeInTheDocument()
  })

  it('si falta stock al confirmar, la tarjeta lo dice', async () => {
    mocks.confirmExtraMeal.mockResolvedValue({ data: [{ foodId: FOODS.pollo.id, quantity: 50, userId: 'u1' }], error: null })
    withExtras([extra('e1', [foods('u1')])])
    setup()
    await screen.findByText('Almuerzo · 14:30')
    const one = within(card('e1'))
    await userEvent.click(one.getByRole('button', { name: /Merienda de cumpleaños/ }))
    await userEvent.click(one.getByRole('button', { name: 'He comido esto' }))
    expect(await one.findByText('No había en casa: Pechuga de pollo.')).toBeInTheDocument()
  })

  it('un fallo al confirmar se dice y no recarga', async () => {
    mocks.confirmExtraMeal.mockResolvedValue({ data: null, error: { message: 'No se ha podido confirmar. Inténtalo de nuevo.' } })
    withExtras([extra('e1', [foods('u1')])])
    setup()
    await screen.findByText('Almuerzo · 14:30')
    const one = within(card('e1'))
    await userEvent.click(one.getByRole('button', { name: /Merienda de cumpleaños/ }))
    await userEvent.click(one.getByRole('button', { name: 'He comido esto' }))
    expect(await one.findByRole('alert')).toHaveTextContent('No se ha podido confirmar')
    expect(mocks.fetchDayData).toHaveBeenCalledTimes(1)
  })

  it('fecha futura: sin «He comido esto» y con «se apunta ese día»', async () => {
    withExtras([extra('e1', [foods('u1')], { date: FUTURE })])
    setup(`?dia=${FUTURE}`)
    await screen.findByText('Almuerzo · 14:30')
    const one = within(card('e1'))
    await userEvent.click(one.getByRole('button', { name: /Merienda de cumpleaños/ }))
    expect(one.queryByRole('button', { name: 'He comido esto' })).not.toBeInTheDocument()
    expect(one.getByText(/lista de la compra/)).toBeInTheDocument()
    expect(one.getByText('Se podrá marcar como hecha ese día.')).toBeInTheDocument()
  })

  it('confirmada: una fila por persona con su origen, sin «Editar», y suma a lo comido', async () => {
    withExtras([extra('e1', [foods('u1', '2026-11-04T09:00:00Z')])])
    setup()
    await screen.findByText('Almuerzo · 14:30')
    const one = within(card('e1'))
    expect(one.getByRole('listitem')).toHaveTextContent(/^Comí · 165 kcal$/)
    expect(one.queryByRole('button', { name: 'He comido esto' })).not.toBeInTheDocument()
    expect(screen.getByText(/^comido 165 \/ /)).toBeInTheDocument()
    await menu(one)
    expect(screen.queryByRole('menuitem', { name: 'Editar comida' })).not.toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Deshacer' })).toBeInTheDocument()
  })

  it('confirmada y estimada: «comió · 640 kcal estimadas» y lo escrito debajo; fuera lleva «fuera»', async () => {
    withExtras([extra('e1', [estimate('u1', '2026-11-04T09:00:00Z')], { away: true })])
    setup()
    await screen.findByText('Almuerzo · 14:30')
    const one = within(card('e1'))
    expect(one.getByRole('listitem')).toHaveTextContent(/^Fuera · 640 kcal estimadas$/)
    await userEvent.click(one.getByRole('button', { name: /Merienda de cumpleaños/ }))
    expect(one.getByText(/640 kcal estimadas/)).toBeInTheDocument()
    expect(one.getByText('Un cruasán a la plancha y un café con leche grande')).toBeInTheDocument()
  })

  it('«Deshacer» deshace lo de la persona y recarga', async () => {
    withExtras([extra('e1', [foods('u1', '2026-11-04T09:00:00Z')])])
    setup()
    await screen.findByText('Almuerzo · 14:30')
    await menu(within(card('e1')))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Deshacer' }))
    expect(mocks.undoExtraMeal).toHaveBeenCalledWith('h1', 'e1', 'u1')
    await waitFor(() => expect(mocks.fetchDayData).toHaveBeenCalledTimes(2))
  })

  it('pendiente: «Editar comida» lleva al formulario con su día y vista', async () => {
    withExtras([extra('e1', [foods('u1')])])
    setup(`?dia=${TODAY}&vista=casa`)
    await screen.findByText('Almuerzo · 14:30')
    await menu(within(card('e1')))
    expect(screen.getByRole('menuitem', { name: 'Editar comida' })).toHaveAttribute('href', `/comida-puntual?fecha=${TODAY}&editar=e1&vista=casa`)
  })

  it('«Borrar comida» pregunta en el sitio y borra al confirmar', async () => {
    withExtras([extra('e1', [foods('u1')])])
    setup()
    await screen.findByText('Almuerzo · 14:30')
    await menu(within(card('e1')))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Borrar comida' }))

    const ask = within(card('e1')).getByRole('group', { name: 'Borrar comida' })
    expect(ask).toHaveTextContent('¿Borrar «Merienda de cumpleaños»?')
    expect(mocks.deleteExtraMeal).not.toHaveBeenCalled()
    await userEvent.click(within(ask).getByRole('button', { name: 'Borrar' }))
    expect(mocks.deleteExtraMeal).toHaveBeenCalledWith('h1', 'e1')
    await waitFor(() => expect(mocks.fetchDayData).toHaveBeenCalledTimes(2))
  })

  it('«Cancelar» al borrar no borra nada; si lo confirmado salió del stock, se avisa de que vuelve', async () => {
    withExtras([extra('e1', [foods('u1', '2026-11-04T09:00:00Z')])])
    setup()
    await screen.findByText('Almuerzo · 14:30')
    await menu(within(card('e1')))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Borrar comida' }))
    const ask = within(card('e1')).getByRole('group', { name: 'Borrar comida' })
    expect(ask).toHaveTextContent('lo que salió vuelve al stock')
    await userEvent.click(within(ask).getByRole('button', { name: 'Cancelar' }))
    expect(within(card('e1')).queryByRole('group', { name: 'Borrar comida' })).not.toBeInTheDocument()
    expect(mocks.deleteExtraMeal).not.toHaveBeenCalled()
  })

  it('borrar una estimada confirmada dice que no salió nada del stock', async () => {
    withExtras([extra('e1', [estimate('u1', '2026-11-04T09:00:00Z')])])
    setup()
    await screen.findByText('Almuerzo · 14:30')
    await menu(within(card('e1')))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Borrar comida' }))
    expect(within(card('e1')).getByRole('group', { name: 'Borrar comida' })).toHaveTextContent('no salió nada del stock')
  })

  it('un fallo al borrar se dice y la pregunta sigue', async () => {
    mocks.deleteExtraMeal.mockResolvedValue({ data: null, error: { message: 'No se ha podido borrar.' } })
    withExtras([extra('e1', [foods('u1')])])
    setup()
    await screen.findByText('Almuerzo · 14:30')
    await menu(within(card('e1')))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Borrar comida' }))
    await userEvent.click(within(within(card('e1')).getByRole('group', { name: 'Borrar comida' })).getByRole('button', { name: 'Borrar' }))
    expect(await within(card('e1')).findByRole('alert')).toHaveTextContent('No se ha podido borrar.')
  })

  it('texto largo: el título se lee entero, igual plegada y abierta', async () => {
    const long = 'Merienda del cumpleaños de la abuela en casa de los tíos con tarta de queso, chocolate y algo salado'
    withExtras([extra('e1', [foods('u1')], { name: long })])
    setup()
    await screen.findByText('Almuerzo · 14:30')
    const title = within(card('e1')).getByRole('heading', { name: long })
    expect(title).toHaveClass('break-words')
    await userEvent.click(within(card('e1')).getByRole('button', { name: /Merienda del cumpleaños/ }))
    expect(within(card('e1')).getByRole('heading', { name: long })).toBe(title)
  })
})
