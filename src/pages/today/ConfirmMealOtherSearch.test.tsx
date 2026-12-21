import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { choose } from '@/test/confirmChoice'
import { DAY, dayData } from '@/test/dayData'
import { FOODS, SALMON_CON_PATATA, makeFood } from '@/test/dayFixtures'
import { openManualFood } from '@/test/openManualFood'
import { makeProduct } from '@/test/productFixtures'
import { ConfirmMealPage } from './ConfirmMealPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchDayData: vi.fn(),
  confirmMeal: vi.fn(),
  fetchBatchPlan: vi.fn(),
  moveStock: vi.fn(),
  searchMercadonaProducts: vi.fn(),
  createFood: vi.fn(),
  recoverPendingFood: vi.fn(),
}))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/mercadona', () => ({
  searchMercadonaProducts: mocks.searchMercadonaProducts,
  fetchProductEan: vi.fn().mockResolvedValue({ data: null, error: null }),
}))
vi.mock('@/lib/foodSearch', () => ({ lookupFoodMacros: vi.fn().mockResolvedValue({ kind: 'none' }) }))
vi.mock('@/lib/foods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foods')>()),
  createFood: mocks.createFood,
  recoverPendingFood: mocks.recoverPendingFood,
}))
vi.mock('@/lib/today', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/today')>()),
  fetchDayData: mocks.fetchDayData,
}))
vi.mock('@/lib/mealLogs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/mealLogs')>()),
  confirmMeal: mocks.confirmMeal,
}))
vi.mock('@/lib/plan', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/plan')>()),
  fetchBatchPlan: mocks.fetchBatchPlan,
}))
vi.mock('@/lib/stock', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/stock')>()),
  moveStock: mocks.moveStock,
}))

const stockItem = (extra: Record<string, unknown>) => ({
  id: 's1',
  foodId: FOODS.pollo.id,
  dishId: null,
  location: 'fridge' as const,
  openedOn: null,
  listWeek: null,
  createdAt: '2026-11-01T10:00:00Z',
  quantity: 450,
  ...extra,
})

function setup() {
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>Pantalla Hoy</p> },
      { path: '/comida/:date/:meal', element: <ConfirmMealPage /> },
    ],
    { initialEntries: [`/comida/${DAY}/lunch`] },
  )
  render(<RouterProvider router={router} />)
  return router
}

const cardOf = (userId: string) => within(document.querySelector<HTMLElement>(`[data-other-card="${userId}"]`)!)

// Abre el buscador de «Otra cosa» de una persona y, si se pide, busca.
async function openSearch(user: ReturnType<typeof userEvent.setup>, userId: string, query?: string) {
  await user.click(cardOf(userId).getByRole('button', { name: /Añadir plato, sobras o alimento/ }))
  const sheet = await screen.findByRole('dialog')
  if (query) await user.type(within(sheet).getByLabelText('Buscar'), query)
  return sheet
}

describe('«Otra cosa» con el buscador generalizado', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-04T10:00:00'))
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h1' } })
    // Pollo en casa, sobras de salmón y la zanahoria «a ojo»; el AOVE es el básico con calorías.
    const base = dayData({
      stock: [stockItem({}), stockItem({ id: 's2', foodId: null, dishId: SALMON_CON_PATATA.id, quantity: 2 })],
    })
    const foods = base.foods.map((food) => (food.id === FOODS.zanahoria.id ? { ...food, stockMode: 'presence' as const } : food))
    mocks.fetchDayData.mockResolvedValue({ data: { ...base, foods }, error: null })
    mocks.confirmMeal.mockResolvedValue({ data: [], error: null })
    mocks.moveStock.mockResolvedValue({ data: null, error: null })
    mocks.searchMercadonaProducts.mockResolvedValue({ data: [], error: null })
    mocks.recoverPendingFood.mockResolvedValue(null)
  })

  it('al abrir ofrece crear, sobras, platos y los alimentos por grupo', async () => {
    const user = userEvent.setup()
    setup()
    await choose(user, 'Laura', 'other')
    const sheet = await openSearch(user, 'u2')

    for (const text of ['Crear alimento nuevo…', 'Sobras en casa', 'Platos cocinados ahora', 'Alimentos en casa', 'Básicos', 'A ojo']) {
      expect(within(sheet).getByText(text)).toBeInTheDocument()
    }
    expect(within(sheet).getByRole('button', { name: 'Salmón con patata · 2 raciones' })).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: FOODS.pollo.name })).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: FOODS.aove.name })).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: FOODS.zanahoria.name })).toBeInTheDocument()
  })

  it('al buscar, lo de casa va primero, debajo Mercadona y siempre crear a mano', async () => {
    mocks.searchMercadonaProducts.mockResolvedValue({ data: [makeProduct('p-pollo', 'Pollo asado entero')], error: null })
    const user = userEvent.setup()
    setup()
    await choose(user, 'Laura', 'other')
    const sheet = await openSearch(user, 'u2', 'pollo')

    expect(await within(sheet).findByRole('button', { name: /Pollo asado entero/ })).toBeInTheDocument()
    const text = sheet.textContent ?? ''
    expect(text.indexOf(FOODS.pollo.name)).toBeLessThan(text.indexOf('En Mercadona'))
    expect(text.indexOf('En Mercadona')).toBeLessThan(text.indexOf('Pollo asado entero'))
    expect(within(sheet).getByRole('button', { name: 'Crear «Pollo» a mano' })).toBeInTheDocument()
  })

  it('sobras y platos se añaden desde el mismo buscador', async () => {
    const user = userEvent.setup()
    setup()
    await choose(user, 'Laura', 'other')

    let sheet = await openSearch(user, 'u2', 'salmón')
    await user.click(within(sheet).getByRole('button', { name: 'Salmón con patata · 2 raciones' }))
    sheet = await openSearch(user, 'u2', 'lentejas')
    await user.click(within(sheet).getByRole('button', { name: 'Lentejas con pollo' }))

    expect(cardOf('u2').getByRole('textbox', { name: 'Salmón con patata' })).toBeInTheDocument()
    expect(cardOf('u2').getByText('Cocinado ahora: revisa los gramos de la ración.')).toBeInTheDocument()
  })

  it('crear un alimento sin stock lo apunta en su comida y confirmar no bloquea', async () => {
    const created = makeFood('f-tortitas', 'Tortitas', 300, 10, 40, 10, { category: 'carb' })
    mocks.createFood.mockResolvedValue({ food: created, savedId: created.id, error: null })
    const user = userEvent.setup()
    setup()
    await choose(user, 'Laura', 'other')

    const sheet = await openSearch(user, 'u2', 'tortitas')
    await user.click(await within(sheet).findByRole('button', { name: 'Crear «Tortitas» a mano' }))
    expect(await screen.findByRole('heading', { name: 'Nuevo alimento' })).toBeInTheDocument()
    await openManualFood()
    for (const label of [/^Kcal/, /^Proteína/, /^Hidratos/, /^Grasa/]) {
      await user.type(screen.getByRole('textbox', { name: label }), '1')
    }
    await user.click(screen.getByRole('button', { name: 'Guardar y usar' }))

    // Queda apuntado solo en la tarjeta de quien lo creó, con el aviso de falta (que no bloquea).
    expect(await cardOf('u2').findByRole('textbox', { name: 'Tortitas' })).toBeInTheDocument()
    expect(cardOf('u2').getByText(/Falta 1 ingrediente en casa/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(1))
    const input = mocks.confirmMeal.mock.calls[0][1]
    expect(input.logs[1]).toMatchObject({ userId: 'u2', status: 'other' })
    expect(input.logs[1].macros.kcal).toBeGreaterThan(0)
    const line = input.lines.find((item: { foodId?: string }) => item.foodId === created.id)
    expect(line?.quantity).toBeGreaterThan(0)
    expect(line?.userId).toBe('u2')
  })

  it('cancelar la creación vuelve a la comida sin perder lo apuntado', async () => {
    const user = userEvent.setup()
    setup()
    await choose(user, 'Laura', 'other')
    let sheet = await openSearch(user, 'u2')
    await user.click(within(sheet).getByRole('button', { name: FOODS.pollo.name }))
    expect(cardOf('u2').getByRole('textbox', { name: FOODS.pollo.name })).toBeInTheDocument()

    sheet = await openSearch(user, 'u2', 'tortitas')
    await user.click(await within(sheet).findByRole('button', { name: 'Crear «Tortitas» a mano' }))
    await user.click(await screen.findByRole('button', { name: 'Volver a la comida' }))

    expect(await cardOf('u2').findByRole('textbox', { name: FOODS.pollo.name })).toBeInTheDocument()
    expect(mocks.createFood).not.toHaveBeenCalled()
  })
})
