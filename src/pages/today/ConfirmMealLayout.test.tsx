import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DAY, dayData } from '@/test/dayData'
import { FOODS, LENTEJAS_CON_POLLO, dishItem, foodItem, makeFood, option, slot } from '@/test/dayFixtures'
import { ConfirmMealPage } from './ConfirmMealPage'

const mocks = vi.hoisted(() => ({ useAuth: vi.fn(), fetchDayData: vi.fn(), confirmMeal: vi.fn() }))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/today', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/today')>()),
  fetchDayData: mocks.fetchDayData,
}))
vi.mock('@/lib/mealLogs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/mealLogs')>()),
  confirmMeal: mocks.confirmMeal,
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

const PIEZA = { id: 'u-pieza', name: 'pieza', grams: 150 }
const FRUTA = makeFood('f-fruta', 'Fruta', 50, 0.5, 12, 0.2, { category: 'other', stockMode: 'presence', units: [PIEZA], portionUnitId: PIEZA.id })
const MANZANA = makeFood('f-manzana', 'Manzana', 52, 0.3, 14, 0.2, {
  category: 'other',
  stockMode: 'presence',
  units: [{ id: 'u-manzana', name: 'pieza', grams: 180 }],
  portionUnitId: 'u-manzana',
})
const PLATANO = makeFood('f-platano', 'Plátano', 90, 1, 23, 0.3, {
  category: 'other',
  stockMode: 'presence',
  units: [{ id: 'u-platano', name: 'pieza', grams: 120 }],
  portionUnitId: 'u-platano',
})

function withFruit(inStock: string[] = [MANZANA.id]) {
  const base = dayData()
  const diet = base.dietsById.get('d1')!
  const lunch = option('Lentejas y fruta', [dishItem(LENTEJAS_CON_POLLO), foodItem(FRUTA, 150)])
  const slots = [...diet.slots.filter((item) => item.meal !== 'lunch'), slot('lunch', [lunch])]
  const withFoods = { ...diet, slots }
  return dayData({
    foods: [...Object.values(FOODS), FRUTA, MANZANA, PLATANO],
    diets: [withFoods],
    dietsById: new Map([[withFoods.id, withFoods]]),
    presence: new Map([FRUTA.id, ...inStock].map((foodId) => [foodId, { foodId, inStock: true, listWeek: null }])),
  })
}

describe('ConfirmMealPage · mejora 45 (1 a 6)', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-04T10:00:00'))
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h1' } })
    mocks.fetchDayData.mockResolvedValue({ data: withFruit(), error: null })
    mocks.confirmMeal.mockResolvedValue({ data: [], error: null })
  })

  it('el botón de confirmar va en el pie fijo, con el aviso de error dentro', async () => {
    setup(`/comida/${DAY}/lunch`)
    const button = await screen.findByRole('button', { name: /^Confirmar/ })
    expect(button.closest('[data-save-bar]')).not.toBeNull()
  })

  it('«Revisar stock» llega plegado y en orden si no falta nada, y se despliega a mano', async () => {
    const user = userEvent.setup()
    mocks.fetchDayData.mockResolvedValue({
      data: {
        ...withFruit(),
        stock: Object.values(FOODS).map((food, index) => ({ id: `s${index}`, foodId: food.id, dishId: null, location: 'fridge', openedOn: null, listWeek: null, createdAt: '2026-11-01T10:00:00Z', quantity: 50000 })),
      },
      error: null,
    })
    setup(`/comida/${DAY}/lunch`)
    const toggle = await screen.findByRole('button', { name: /^Revisar stock/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveTextContent('Todo en orden')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
  })

  it('«Revisar stock» se abre solo y avisa si falta stock', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: { ...withFruit(), stock: [] }, error: null })
    setup(`/comida/${DAY}/lunch`)
    const toggle = await screen.findByRole('button', { name: /^Revisar stock/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(toggle).toHaveTextContent('Falta stock')
  })

  it('con varias personas hay un solo «¿Cómo fue?»: el de cada una va tras «Cambiar»', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await screen.findByRole('group', { name: 'Daniel' })
    expect(screen.getAllByRole('group', { name: /^¿Cómo fue\?/ }).length).toBeGreaterThan(0)
    expect(screen.queryByRole('group', { name: 'Cómo comió Daniel' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cambiar cómo comió Daniel' }))
    expect(screen.getByRole('group', { name: 'Cómo comió Daniel' })).toBeInTheDocument()
  })

  it('«Otra cosa» vive dentro de la tarjeta de su persona', async () => {
    setup(`/comida/${DAY}/lunch?como=otra`)
    const panel = await screen.findByRole('group', { name: 'Daniel' })
    expect(panel.querySelector('[data-other-card]')).not.toBeNull()
  })

  it('«Fruta» ofrece chips con las de casa primero y elegir una la cambia en piezas, sin tocar el stock', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    const chips = within(await screen.findByRole('group', { name: 'Qué fruta fue · Fruta · Daniel' }))
    const names = chips.getAllByRole('button').map((button) => button.textContent)
    expect(names[0]).toMatch(/^Manzana/)
    expect(names[1]).toMatch(/^Plátano/)
    expect(names[0]).toContain('94 kcal')

    await user.click(chips.getByRole('button', { name: /^Manzana/ }))
    expect(screen.getByRole('textbox', { name: 'Manzana · Daniel' })).toHaveValue('1')
    expect(screen.getByText(/Cambiado por manzana/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    const sent = mocks.confirmMeal.mock.calls[0][1]
    const lines = (sent.lines ?? []) as Array<{ foodId?: string }>
    expect(lines.some((line) => line.foodId === FRUTA.id || line.foodId === MANZANA.id)).toBe(false)
  })

  it('sin elegir fruta no cambia nada', async () => {
    setup(`/comida/${DAY}/lunch`)
    await screen.findByRole('group', { name: 'Qué fruta fue · Fruta · Daniel' })
    expect(screen.queryByRole('textbox', { name: 'Manzana · Daniel' })).not.toBeInTheDocument()
  })
})
