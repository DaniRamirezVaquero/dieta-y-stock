import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MealLog } from '@/lib/mealLogs'
import { chooseUnit } from '@/test/chooseUnit'
import { expandStock } from '@/test/confirmChoice'
import { DAY, dayData } from '@/test/dayData'
import { FOODS, LENTEJAS_CON_POLLO, dishItem, foodItem, makeFood, option, slot } from '@/test/dayFixtures'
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

// Un yogur con su unidad de ración, un aguacate «a ojo» que cuenta kcal (ración de 200 g) y unas espinacas «a ojo» que
// casi no cuentan.
const YOGUR = makeFood('f-yogur-ud', 'Yogur casero', 100, 4, 5, 3, {
  category: 'other',
  units: [{ id: 'u-yogur', name: 'yogur', grams: 125 }],
  portionUnitId: 'u-yogur',
})
const AGUACATE = makeFood('f-aguacate', 'Aguacate', 160, 2, 9, 15, {
  category: 'other',
  stockMode: 'presence',
  units: [{ id: 'u-aguacate', name: 'aguacate', grams: 200 }],
  portionUnitId: 'u-aguacate',
})
const ESPINACAS = makeFood('f-espinacas', 'Espinacas frescas', 24, 3, 2, 0.4, { category: 'other', stockMode: 'presence' })

function withUnits(presence: Array<[string, boolean]> = [[ESPINACAS.id, true], [AGUACATE.id, true]]) {
  const base = dayData()
  const diet = base.dietsById.get('d1')!
  const lunch = option('Lentejas y verdura', [dishItem(LENTEJAS_CON_POLLO), foodItem(ESPINACAS, 50), foodItem(AGUACATE, 50)])
  const snack = option('Yogur', [foodItem(YOGUR, 125)])
  const slots = [
    ...diet.slots.filter((item) => item.meal !== 'lunch' && item.meal !== 'snack'),
    slot('lunch', [lunch]),
    slot('snack', [snack]),
  ]
  const withFoods = { ...diet, slots }
  return dayData({
    foods: [...Object.values(FOODS), YOGUR, AGUACATE, ESPINACAS],
    diets: [withFoods],
    dietsById: new Map([[withFoods.id, withFoods]]),
    presence: new Map(presence.map(([foodId, inStock]) => [foodId, { foodId, inStock, listWeek: null }])),
  })
}

const sentInput = () => mocks.confirmMeal.mock.calls[0][1]
const kcalOf = (index: number) => Number(screen.getAllByText(/≈ \d+ kcal/)[index].textContent!.replace(/\D/g, ''))

describe('ConfirmMealPage · unidades caseras y «Se acabó»', () => {
  afterEach(() => {
    cleanup()
    localStorage.clear()
    vi.useRealTimers()
  })
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-04T10:00:00'))
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h1' } })
    mocks.fetchDayData.mockResolvedValue({ data: withUnits(), error: null })
    mocks.confirmMeal.mockResolvedValue({ data: [], error: null })
    mocks.replaceMealConfirmation.mockResolvedValue({ data: [], error: null })
  })

  it('al salir sin confirmar y volver, el campo sigue en la unidad elegida con los mismos gramos (issue 357)', async () => {
    const user = userEvent.setup()
    const router = setup(`/comida/${DAY}/snack`)
    const name = 'Yogur casero · Daniel'
    // El selector del propio campo (en «Sale del stock», si está abierto, hay otro).
    const chip = () => within(screen.getByRole('textbox', { name }).parentElement!).getByRole('button', { name: /^Unidad: / })
    await screen.findByRole('textbox', { name })
    await chooseUnit(user, 'g', chip())
    expect(screen.getByRole('textbox', { name })).toHaveValue('125')

    await router.navigate('/')
    await screen.findByText('Pantalla Hoy')
    await router.navigate(`/comida/${DAY}/snack`)

    expect(await screen.findByRole('textbox', { name })).toHaveValue('125')
    await chooseUnit(user, 'yogur', chip())
    await router.navigate('/')
    await screen.findByText('Pantalla Hoy')
    await router.navigate(`/comida/${DAY}/snack`)
    expect(await screen.findByRole('textbox', { name })).toHaveValue('1')
  })

  it('un alimento de ración sale en unidades, con sus gramos debajo, y escribir «2» manda 250 g', async () => {
    const user = userEvent.setup()
    mocks.fetchDayData.mockResolvedValue({
      data: { ...withUnits(), stock: [{ id: 's9', foodId: YOGUR.id, dishId: null, location: 'fridge', openedOn: null, listWeek: null, createdAt: '2026-11-01T10:00:00Z', quantity: 1000 }] },
      error: null,
    })
    setup(`/comida/${DAY}/snack`)

    await expandStock(user)
    const field = await screen.findByRole('textbox', { name: 'Yogur casero · Daniel' })
    expect(field).toHaveValue('1')
    expect(screen.getAllByText('= 125 g').length).toBeGreaterThan(0)
    await user.clear(field)
    await user.type(field, '2')
    expect(screen.getByText('= 250 g')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    const sent = sentInput().lines.find((line: { foodId?: string; userId?: string }) => line.foodId === YOGUR.id && line.userId === 'u1')
    expect(sent.quantity).toBe(250)
  })

  it('el selector de unidad cambia cómo se escribe, no la cantidad: en gramos se teclea 200 y se manda 200 g', async () => {
    const user = userEvent.setup()
    mocks.fetchDayData.mockResolvedValue({
      data: { ...withUnits(), stock: [{ id: 's9', foodId: YOGUR.id, dishId: null, location: 'fridge', openedOn: null, listWeek: null, createdAt: '2026-11-01T10:00:00Z', quantity: 1000 }] },
      error: null,
    })
    setup(`/comida/${DAY}/snack`)

    await expandStock(user)
    const field = await screen.findByRole('textbox', { name: 'Yogur casero · Daniel' })
    const unit = within(field.closest('li')!).getByRole('button', { name: /^Unidad: yogur, 125 g\. Cambiar unidad$/ })

    await chooseUnit(user, 'g', unit)
    expect(field).toHaveValue('125')
    await chooseUnit(user, 'yogur', unit)
    expect(field).toHaveValue('1')

    await chooseUnit(user, 'g', unit)
    await user.clear(field)
    await user.type(field, '200')
    await chooseUnit(user, 'yogur', unit)
    expect(field).toHaveValue('1,6')

    await chooseUnit(user, 'g', unit)
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    const sent = sentInput().lines.find((line: { foodId?: string; userId?: string }) => line.foodId === YOGUR.id && line.userId === 'u1')
    expect(sent.quantity).toBe(200)
  })

  it('un alimento sin unidades caseras se queda en gramos, sin selector', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)

    await expandStock(user)
    expect((await screen.findAllByRole('textbox', { name: /Pechuga de pollo/ })).length).toBeGreaterThan(0)
    const row = screen.getAllByRole('textbox', { name: /Pechuga de pollo/ })[0].closest('li')!
    expect(within(row).queryByRole('button', { name: /Cambiar unidad/ })).not.toBeInTheDocument()
  })

  it('con el «¼» o «1/2» del campo de lo «a ojo» que cuenta kcal cambian las kcal y se guarda en el detalle', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)

    const field = await screen.findByRole('textbox', { name: 'Aguacate · Daniel' })
    expect(field).toHaveValue('¼')
    expect(screen.getAllByText('= 50 g').length).toBeGreaterThan(0)
    expect(screen.getAllByText('A ojo: no resta del stock').length).toBeGreaterThan(0)
    const before = kcalOf(0)
    await user.clear(field)
    await user.type(field, '1/2')
    expect(screen.getByText('= 100 g')).toBeInTheDocument()
    await waitFor(() => expect(kcalOf(0)).toBe(before + 80))

    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    const log = sentInput().logs.find((item: MealLog) => item.userId === 'u1') as MealLog
    expect(log.status).toBe('adjusted')
    expect(log.detail!.mains[`${'byeye:'}${AGUACATE.id}`]).toBe(100)
    // Lo «a ojo» no sale del stock.
    expect(sentInput().lines.some((line: { foodId?: string }) => line.foodId === AGUACATE.id)).toBe(false)
  })

  it('lo «a ojo» de pocas kcal tiene su campo en cada tarjeta y se puede dar por acabado: «Se acabó» manda finished', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)

    const card = within(await screen.findByRole('group', { name: 'A ojo' }))
    expect(screen.getByRole('textbox', { name: 'Espinacas frescas · Daniel' })).toBeInTheDocument()
    expect(card.getByText(/Espinacas frescas/)).toBeInTheDocument()
    // Una sola fila por alimento aunque coman dos.
    expect(card.getAllByRole('button', { name: /: Espinacas frescas$/ })).toHaveLength(1)
    await user.click(card.getByRole('button', { name: 'No queda: Espinacas frescas' }))
    expect(card.getByRole('button', { name: 'Deshacer: No queda Espinacas frescas' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    expect(sentInput().finished).toEqual([ESPINACAS.id])
    const [first, second] = sentInput().logs as MealLog[]
    expect(first.detail!.finished).toEqual([ESPINACAS.id])
    expect(second.detail!.finished).toEqual([])
  })

  it('«Deshacer» quita la marca y no manda nada', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await user.click(await screen.findByRole('button', { name: 'No queda: Espinacas frescas' }))
    await user.click(screen.getByRole('button', { name: 'Deshacer: No queda Espinacas frescas' }))
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    expect(sentInput().finished).toEqual([])
  })

  it('lo que ya «no hay» no se puede dar por acabado: la tarjeta «A ojo» no sale, pero sus cantidades siguen', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: withUnits([[ESPINACAS.id, false], [AGUACATE.id, false]]), error: null })
    setup(`/comida/${DAY}/lunch`)
    await screen.findByRole('textbox', { name: 'Aguacate · Daniel' })
    expect(screen.queryByRole('group', { name: 'A ojo' })).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Espinacas frescas · Daniel' })).toBeInTheDocument()
  })

  it('si nadie come lo del plan no hay «Se acabó»', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch?como=fuera`)
    await screen.findByRole('button', { name: 'Guardar' })
    expect(screen.queryByRole('group', { name: 'A ojo' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    expect(sentInput().finished).toEqual([])
  })

  it('al editar, lo marcado al confirmar sigue marcado aunque ya «no haya», y deshacerlo lo manda vacío', async () => {
    const user = userEvent.setup()
    const saved: MealLog = {
      userId: 'u1',
      status: 'eaten',
      awaySize: null,
      macros: { kcal: 500, protein: 40, carbs: 50, fat: 10 },
      fromPot: false,
      detail: { v: 1, mains: {}, lines: {}, other: [], added: [], finished: [ESPINACAS.id], byEye: [] },
    }
    mocks.fetchDayData.mockResolvedValue({
      data: {
        ...withUnits([[ESPINACAS.id, false], [AGUACATE.id, true]]),
        confirmations: [{ date: DAY, meal: 'lunch', missing: [], logs: [saved] }],
      },
      error: null,
    })
    setup(`/comida/${DAY}/lunch?para=u1&editar=1`)

    const card = within(await screen.findByRole('group', { name: 'A ojo' }))
    await user.click(card.getByRole('button', { name: 'Deshacer: No queda Espinacas frescas' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(mocks.replaceMealConfirmation).toHaveBeenCalled())
    expect(mocks.replaceMealConfirmation.mock.calls[0][1].finished).toEqual([])
  })
})

describe('ConfirmMealPage · editar con unidades', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-04T10:00:00'))
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h1' } })
    mocks.replaceMealConfirmation.mockResolvedValue({ data: [], error: null })
  })

  it('una línea guardada en gramos se recarga en la unidad del campo, no como si fueran unidades', async () => {
    const user = userEvent.setup()
    const saved: MealLog = {
      userId: 'u1',
      status: 'adjusted',
      awaySize: null,
      macros: { kcal: 100, protein: 5, carbs: 5, fat: 3 },
      fromPot: false,
      detail: { v: 1, mains: {}, lines: { [`fixed:${YOGUR.id}:u1`]: 250 }, other: [], added: [], finished: [], byEye: [] },
    }
    mocks.fetchDayData.mockResolvedValue({
      data: { ...withUnits(), confirmations: [{ date: DAY, meal: 'snack', missing: [], logs: [saved] }] },
      error: null,
    })
    setup(`/comida/${DAY}/snack?para=u1&editar=1`)

    // El suelto sin plato se corrige en la tarjeta de su persona (issue 290), en su unidad:
    // 250 g guardados se recargan como 2 yogures, no como 250.
    const field = await screen.findByRole('textbox', { name: /^Yogur casero ·/ })
    expect(field).toHaveValue('2')
    // Guardar sin tocar nada no manda nada (issue 298): se sube a 3 para ver lo que se manda.
    await user.clear(field)
    await user.type(field, '3')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(mocks.replaceMealConfirmation).toHaveBeenCalled())
    const sent = mocks.replaceMealConfirmation.mock.calls[0][1].lines.find((line: { foodId?: string }) => line.foodId === YOGUR.id)
    expect(sent.quantity).toBe(375)
  })
})
