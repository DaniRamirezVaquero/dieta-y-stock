import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import { buildMealDetail } from '@/lib/mealDetail'
import type { MealLog } from '@/lib/mealLogs'
import { chosen, expandStock, rowAction } from '@/test/confirmChoice'
import { DAY, dayData } from '@/test/dayData'
import { FOODS } from '@/test/dayFixtures'
import { ConfirmMealPage } from './ConfirmMealPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchDayData: vi.fn(),
  confirmMeal: vi.fn(),
  replaceMealConfirmation: vi.fn(),
  fetchBatchPlan: vi.fn(),
}))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/today', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/today')>()),
  fetchDayData: mocks.fetchDayData,
}))
vi.mock('@/lib/mealLogs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/mealLogs')>()),
  confirmMeal: mocks.confirmMeal,
  replaceMealConfirmation: mocks.replaceMealConfirmation,
}))
vi.mock('@/lib/plan', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/plan')>()),
  fetchBatchPlan: mocks.fetchBatchPlan,
}))

function setup(url: string) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>Pantalla Hoy</p> },
      { path: '/comida/:date/:meal', element: <ConfirmMealPage /> },
    ],
    { initialEntries: [url] },
  )
  render(<RouterProvider router={router} />)
  return router
}

const stockOf = (id: string, foodId: string, quantity = 450) => ({
  id,
  foodId,
  dishId: null,
  location: 'fridge' as const,
  openedOn: null,
  listWeek: null,
  createdAt: '2026-11-01T10:00:00Z',
  quantity,
})
const STOCK = [stockOf('s1', FOODS.pollo.id), stockOf('s2', FOODS.pavo.id), stockOf('s3', FOODS.zanahoria.id)]

// La principal de Daniel en el almuerzo y su campo.
const MAIN = buildDayView(dayData(), DAY).people[0].portions!.meals.lunch!.mains[0]
const mainField = () => screen.getByRole('textbox', { name: `${MAIN.foodName} · Daniel` })
const sentLog = (mock: ReturnType<typeof vi.fn>, userId: string) =>
  mock.mock.calls[0][1].logs.find((log: MealLog) => log.userId === userId) as MealLog
const sentLines = (mock: ReturnType<typeof vi.fn>) =>
  mock.mock.calls[0][1].lines as Array<{ foodId?: string; quantity: number; userId?: string | null }>

const savedLog = (detail?: MealLog['detail']): MealLog => ({
  userId: 'u1',
  status: 'adjusted',
  awaySize: null,
  macros: { kcal: 500, protein: 40, carbs: 50, fat: 10 },
  fromPot: true,
  detail,
})

function withSaved(log: MealLog) {
  mocks.fetchDayData.mockResolvedValue({
    data: dayData({ stock: STOCK, confirmations: [{ date: DAY, meal: 'lunch', missing: [], logs: [log] }] }),
    error: null,
  })
}

describe('ConfirmMealPage · editar, «otra cosa» directa, ✕ y cambiar', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-04T10:00:00'))
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h1' } })
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: STOCK }), error: null })
    mocks.confirmMeal.mockResolvedValue({ data: [], error: null })
    mocks.replaceMealConfirmation.mockResolvedValue({ data: [], error: null })
  })

  it('con una cantidad escrita, salir pregunta antes', async () => {
    const user = userEvent.setup()
    const router = setup(`/comida/${DAY}/lunch`)
    await expandStock(user)
    await user.type(mainField(), '1')
    await user.click(screen.getByRole('link', { name: 'Hoy' }))
    expect(await screen.findByText('¿Salir sin confirmar la comida?')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(`/comida/${DAY}/lunch`)
  })

  it('con ?como=otra todos empiezan en «Otra cosa»', async () => {
    setup(`/comida/${DAY}/lunch?como=otra`)
    expect(await chosen('Daniel')).toBe('other')
    expect(await chosen('Laura')).toBe('other')
  })

  it('✕ en un fijo lo quita («Quitado»), no sale del stock y deja a la persona «ajustada»; Deshacer lo devuelve', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await expandStock(user)
    await rowAction(user, 'Zanahoria · Daniel', 'Quitar')
    expect(screen.queryByRole('textbox', { name: 'Zanahoria · Daniel' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Deshacer Zanahoria · Daniel' })).toHaveFocus()

    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    expect(sentLines(mocks.confirmMeal).some((line) => line.foodId === FOODS.zanahoria.id && line.userId === 'u1')).toBe(false)
    expect(sentLog(mocks.confirmMeal, 'u1').status).toBe('adjusted')
    expect(Object.values(sentLog(mocks.confirmMeal, 'u1').detail!.lines)).toContain(0)
  })

  it('Deshacer devuelve el campo con el foco y lo propuesto', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await expandStock(user)
    await rowAction(user, 'Zanahoria · Daniel', 'Quitar')
    await user.click(screen.getByRole('button', { name: 'Deshacer Zanahoria · Daniel' }))
    const field = screen.getByRole('textbox', { name: 'Zanahoria · Daniel' })
    expect(field).toHaveFocus()
    expect(Number(String(field.getAttribute('value')).replace(',', '.'))).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    expect(sentLog(mocks.confirmMeal, 'u1').status).toBe('eaten')
  })

  it('✕ en una principal baja las kcal y la deja «ajustada»', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await screen.findByRole('textbox', { name: `${MAIN.foodName} · Daniel` })
    const before = screen.getAllByText(/≈ \d+ kcal/)[0].textContent
    await rowAction(user, `${MAIN.foodName} · Daniel`, 'Quitar')
    expect(screen.getAllByText(/≈ \d+ kcal/)[0].textContent).not.toBe(before)
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    const log = sentLog(mocks.confirmMeal, 'u1')
    expect(log.status).toBe('adjusted')
    expect(log.detail!.mains[MAIN.ingredientId]).toBe(0)
  })

  it('editar carga lo guardado y «Guardar cambios» reemplaza solo lo de esa persona', async () => {
    const user = userEvent.setup()
    withSaved(savedLog(buildMealDetail({ mains: new Map([[MAIN.ingredientId, 100]]), lines: new Map(), other: [] })))
    const router = setup(`/comida/${DAY}/lunch?para=u1&editar=1`)

    expect(await screen.findByRole('textbox', { name: `${MAIN.foodName} · Daniel` })).toHaveValue('100')
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    // Guardar sin tocar nada no reescribe lo apuntado (issue 298): se toca la principal para guardar.
    await user.clear(mainField())
    await user.type(mainField(), '110')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(mocks.replaceMealConfirmation).toHaveBeenCalledTimes(1))
    expect(mocks.confirmMeal).not.toHaveBeenCalled()
    const logs = mocks.replaceMealConfirmation.mock.calls[0][1].logs as MealLog[]
    expect(logs.map((log) => log.userId)).toEqual(['u1'])
    expect(logs[0].detail!.mains[MAIN.ingredientId]).toBe(110)
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('al editar, la cabecera dice que se edita lo apuntado; al confirmar por primera vez no', async () => {
    withSaved(savedLog())
    setup(`/comida/${DAY}/lunch?para=u1&editar=1`)
    expect(await screen.findByText(/· editando lo apuntado$/)).toBeInTheDocument()
    cleanup()
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: STOCK }), error: null })
    setup(`/comida/${DAY}/lunch`)
    await screen.findByRole('group', { name: 'Daniel' })
    expect(screen.queryByText(/editando lo apuntado/)).not.toBeInTheDocument()
  })

  it('editar una confirmación sin detail parte del plan', async () => {
    withSaved(savedLog())
    setup(`/comida/${DAY}/lunch?para=u1&editar=1`)
    expect(await screen.findByRole('button', { name: 'Guardar cambios' })).toBeInTheDocument()
    expect(mainField()).toHaveValue(String(MAIN.grams).replace('.', ','))
  })

  it('editar empieza con el estado guardado: una «otra cosa» vuelve a su tarjeta', async () => {
    withSaved({
      ...savedLog(buildMealDetail({ mains: new Map(), lines: new Map(), other: [{ key: 'o1', kind: 'food', foodId: FOODS.pavo.id, grams: 80 }] })),
      status: 'other',
      fromPot: false,
    })
    setup(`/comida/${DAY}/lunch?para=u1&editar=1`)
    expect(await chosen('Daniel')).toBe('other')
    expect(screen.getByRole('textbox', { name: 'Pavo' })).toHaveValue('80')
  })

  it('si alguien deshizo la confirmación mientras se editaba, avisa y recarga', async () => {
    const user = userEvent.setup()
    withSaved(savedLog())
    mocks.replaceMealConfirmation.mockResolvedValue({ data: null, error: { message: 'Ya no existe. Vuelve a la lista y recarga.' } })
    setup(`/comida/${DAY}/lunch?para=u1&editar=1`)
    await user.clear(await screen.findByRole('textbox', { name: `${MAIN.foodName} · Daniel` }))
    await user.type(mainField(), '10')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText(/Alguien deshizo esta comida/)).toBeInTheDocument()
    await waitFor(() => expect(mocks.fetchDayData).toHaveBeenCalledTimes(2))
  })

  it('un confirmation_changed al editar sale como alerta y no navega', async () => {
    const user = userEvent.setup()
    withSaved(savedLog())
    mocks.replaceMealConfirmation.mockResolvedValue({ data: null, error: { message: 'Algo de lo que salió ya ha cambiado en el stock.' } })
    const router = setup(`/comida/${DAY}/lunch?para=u1&editar=1`)
    await user.clear(await screen.findByRole('textbox', { name: `${MAIN.foodName} · Daniel` }))
    await user.type(mainField(), '10')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/ya ha cambiado/)
    expect(router.state.location.pathname).toContain('/comida/')
  })

  it('«Cambiar» una principal por otro alimento manda 0 del original y una línea nueva con dueño', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await rowAction(user, `${MAIN.foodName} · Daniel`, 'Cambiar')
    await user.click(await screen.findByRole('button', { name: 'Pavo' }))

    expect(screen.getByText(`Cambiado por pavo`)).toBeInTheDocument()
    const added = screen.getByRole('textbox', { name: 'Pavo · Daniel' })
    expect(Number(String(added.getAttribute('value')).replace(',', '.'))).toBeGreaterThan(0)
    expect(screen.getByText(/en lugar de .* · = (mismo hidrato|misma proteína|mismas kcal)/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    const lines = sentLines(mocks.confirmMeal)
    expect(lines.some((line) => line.foodId === FOODS.pavo.id && line.userId === 'u1' && line.quantity > 0)).toBe(true)
    expect(lines.some((line) => line.foodId === MAIN.foodId && line.userId === 'u1')).toBe(false)
    const log = sentLog(mocks.confirmMeal, 'u1')
    expect(log.status).toBe('adjusted')
    expect(log.detail!.added).toMatchObject([{ userId: 'u1', foodId: FOODS.pavo.id, replaces: `main:u1:${MAIN.ingredientId}` }])
  })

  it('Deshacer un cambio quita el añadido y devuelve el original', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await rowAction(user, `${MAIN.foodName} · Daniel`, 'Cambiar')
    await user.click(await screen.findByRole('button', { name: 'Pavo' }))
    await user.click(screen.getByRole('button', { name: `Deshacer ${MAIN.foodName} · Daniel` }))
    expect(screen.queryByRole('textbox', { name: 'Pavo · Daniel' })).not.toBeInTheDocument()
    expect(mainField()).toBeInTheDocument()
  })

  it('«+ Añadir» propone la compensación de una principal que se comió de menos', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    const field = await screen.findByRole('textbox', { name: `${MAIN.foodName} · Daniel` })
    await user.clear(field)
    await user.type(field, '10')
    await user.click(screen.getByRole('button', { name: /^Añadir alimento a lo de Daniel/ }))
    await user.click(await screen.findByRole('button', { name: 'Pavo' }))
    const added = screen.getByRole('textbox', { name: 'Pavo · Daniel' })
    expect(Number(String(added.getAttribute('value')).replace(',', '.'))).toBeGreaterThan(100 - 1)
    expect(screen.queryByText(/en lugar de/)).not.toBeInTheDocument()
  })

  it('editar carga lo añadido guardado', async () => {
    withSaved(
      savedLog(
        buildMealDetail({
          mains: new Map(),
          lines: new Map(),
          other: [],
          added: [{ key: 'a1', userId: 'u1', foodId: FOODS.pavo.id, grams: 120 }],
        }),
      ),
    )
    setup(`/comida/${DAY}/lunch?para=u1&editar=1`)
    expect(await screen.findByRole('textbox', { name: 'Pavo · Daniel' })).toHaveValue('120')
  })

  it('sin dieta que cubra el día, lo apuntado se corrige sin «Comí» y se reemplaza (issue 302)', async () => {
    const user = userEvent.setup()
    mocks.fetchDayData.mockResolvedValue({
      data: dayData({ diets: [], dietsById: new Map(), confirmations: [{ date: DAY, meal: 'lunch', missing: [], logs: [savedLog()] }] }),
      error: null,
    })
    setup(`/comida/${DAY}/lunch?para=yo&editar=1`)

    const save = await screen.findByRole('button', { name: 'Guardar cambios' })
    expect(screen.queryByText('Comí')).not.toBeInTheDocument()
    expect(await chosen('Daniel')).toBe('other')
    await user.click(screen.getByRole('button', { name: 'Saltada' }))
    await user.click(save)

    await waitFor(() => expect(mocks.replaceMealConfirmation).toHaveBeenCalled())
    expect(sentLog(mocks.replaceMealConfirmation, 'u1').status).toBe('skipped')
  })
})
