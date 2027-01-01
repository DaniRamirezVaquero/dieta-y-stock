import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { macrosOfGrams } from '@/lib/nutrition'
import type { MealLog } from '@/lib/mealLogs'
import { DAY, dayData } from '@/test/dayData'
import { FOODS, foodItem, makeFood, option, slot } from '@/test/dayFixtures'
import { ConfirmMealPage } from './ConfirmMealPage'

const mocks = vi.hoisted(() => ({ useAuth: vi.fn(), fetchDayData: vi.fn(), confirmMeal: vi.fn(), replaceMealConfirmation: vi.fn() }))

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

// La merienda del caso real (issue 290): queso y avena «a gusto», cacao con gramos, sin plato ni papeles.
const QUESO = makeFood('f-queso-fresco', 'Queso fresco 0 %', 45, 8, 3, 0.2, { category: 'protein' })
const CACAO = makeFood('f-cacao', 'Cacao puro', 228, 20, 12, 11, { category: 'other' })
const AVENA = makeFood('f-avena', 'Copos de avena', 370, 13, 60, 7, { category: 'carb' })
const YOGUR = makeFood('f-yogur-griego', 'Yogur griego ligero', 57, 9, 4, 0.2, { category: 'protein' })

const pack = (id: string, foodId: string, quantity: number) => ({
  id,
  foodId,
  dishId: null,
  location: 'fridge' as const,
  openedOn: '2026-11-01',
  listWeek: null,
  createdAt: '2026-11-01T10:00:00Z',
  quantity,
})

function withSnack() {
  const base = dayData()
  const diet = base.dietsById.get('d1')!
  const snack = option('Queso con cacao y avena', [foodItem(QUESO, null), foodItem(CACAO, 10), foodItem(AVENA, null)])
  const withFoods = { ...diet, slots: [...diet.slots.filter((item) => item.meal !== 'snack'), slot('snack', [snack])] }
  return dayData({
    foods: [...Object.values(FOODS), QUESO, CACAO, AVENA, YOGUR],
    diets: [withFoods],
    dietsById: new Map([[withFoods.id, withFoods]]),
    stock: [pack('s-queso', QUESO.id, 1000), pack('s-cacao', CACAO.id, 500), pack('s-avena', AVENA.id, 1000), pack('s-yogur', YOGUR.id, 1000)],
  })
}

const sentInput = () => mocks.confirmMeal.mock.calls[0][1]
const logOf = (userId: string) => (sentInput().logs as MealLog[]).find((log) => log.userId === userId)!
const linesOf = (userId: string) =>
  (sentInput().lines as Array<{ foodId?: string; quantity: number; userId?: string }>).filter((line) => line.userId === userId)
const kcalOf = (index: number) => Number(screen.getAllByText(/≈ [\d.]+ kcal/)[index].textContent!.replace(/\D/g, ''))
const fieldOf = (name: string) => screen.getAllByRole('textbox', { name: new RegExp(`^${name} ·`) })[0]
const menuOf = async (user: ReturnType<typeof userEvent.setup>, name: string, action: RegExp) => {
  await user.click(screen.getAllByRole('button', { name: new RegExp(`^Opciones de ${name} ·`) })[0])
  await user.click(await screen.findByRole('menuitem', { name: action }))
}
const sumMacros = (parts: Array<[typeof QUESO, number]>) =>
  parts.reduce(
    (sum, [food, grams]) => {
      const macros = macrosOfGrams(food, grams)
      return { kcal: sum.kcal + macros.kcal, protein: sum.protein + macros.protein, carbs: sum.carbs + macros.carbs, fat: sum.fat + macros.fat }
    },
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  )

describe('ConfirmMealPage · sueltos «a gusto» (issue 290)', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-04T10:00:00'))
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h1' } })
    mocks.fetchDayData.mockResolvedValue({ data: withSnack(), error: null })
    mocks.confirmMeal.mockResolvedValue({ data: [], error: null })
    mocks.replaceMealConfirmation.mockResolvedValue({ data: [], error: null })
  })

  it('las tres líneas se pintan en la tarjeta con sus gramos, estimados los «a gusto», y menú ⋯', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/snack`)
    await screen.findAllByRole('textbox', { name: /^Queso fresco 0 % ·/ })
    expect(fieldOf('Queso fresco 0 %')).toHaveValue('100')
    expect(fieldOf('Cacao puro')).toHaveValue('10')
    expect(fieldOf('Copos de avena')).toHaveValue('40')
    expect(screen.getAllByText(/gramos estimados/).length).toBeGreaterThanOrEqual(2)

    await user.click(screen.getAllByRole('button', { name: /^Opciones de Queso fresco 0 % ·/ })[0])
    expect(await screen.findByRole('menuitem', { name: /^Cambiar por…/ })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /^Quitar/ })).toBeInTheDocument()
  })

  it('cambiar el queso por yogur propone equivalentes y los macros ya no llevan queso ni su estimación', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/snack`)
    await screen.findAllByRole('textbox', { name: /^Queso fresco 0 % ·/ })
    await menuOf(user, 'Queso fresco 0 %', /^Cambiar por…/)
    await user.click(await screen.findByRole('button', { name: YOGUR.name }))

    // Misma proteína que los 100 g estimados de queso: 8 g ÷ 9 g/100 g, redondeado a pasos de 5 g.
    const yogurField = fieldOf(YOGUR.name)
    expect(yogurField).toHaveValue('90')
    expect(screen.getByText(/Cambiado por yogur griego ligero/i)).toBeInTheDocument()

    // Lo que se comió de verdad fueron 125 g.
    await user.clear(yogurField)
    await user.type(yogurField, '125')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())

    const log = logOf('u1')
    expect(log.status).toBe('adjusted')
    const expected = sumMacros([
      [YOGUR, 125],
      [CACAO, 10],
      [AVENA, 40],
    ])
    expect(log.macros!.kcal).toBeCloseTo(expected.kcal, 5)
    expect(log.macros!.protein).toBeCloseTo(expected.protein, 5)
    expect(log.macros!.carbs).toBeCloseTo(expected.carbs, 5)
    expect(linesOf('u1')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ foodId: YOGUR.id, quantity: 125 }),
        expect.objectContaining({ foodId: CACAO.id, quantity: 10 }),
        expect.objectContaining({ foodId: AVENA.id, quantity: 40 }),
      ]),
    )
    expect(linesOf('u1').some((line) => line.foodId === QUESO.id)).toBe(false)
    expect(log.detail!.lines).toMatchObject({ [`fixed:${QUESO.id}:u1`]: 0 })
    expect(log.detail!.added).toEqual([
      expect.objectContaining({ foodId: YOGUR.id, grams: 125, replaces: `line:fixed:${QUESO.id}:u1` }),
    ])
  })

  it('quitar la avena descuenta su estimación y deshacer restaura los gramos', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/snack`)
    await screen.findAllByRole('textbox', { name: /^Copos de avena ·/ })
    const before = kcalOf(0)
    await menuOf(user, 'Copos de avena', /^Quitar/)
    await waitFor(() => expect(kcalOf(0)).toBe(before - Math.round(macrosOfGrams(AVENA, 40).kcal)))

    await user.click(screen.getAllByRole('button', { name: /^Deshacer Copos de avena ·/ })[0])
    expect(fieldOf('Copos de avena')).toHaveValue('40')
    await waitFor(() => expect(kcalOf(0)).toBe(before))
  })

  it('editar los gramos estimados recalcula los macros al momento', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/snack`)
    await screen.findAllByRole('textbox', { name: /^Queso fresco 0 % ·/ })
    const field = fieldOf('Queso fresco 0 %')
    await user.clear(field)
    await user.type(field, '50')

    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    const expected = sumMacros([
      [QUESO, 50],
      [CACAO, 10],
      [AVENA, 40],
    ])
    expect(logOf('u1').macros!.kcal).toBeCloseTo(expected.kcal, 5)
    expect(logOf('u1').macros!.protein).toBeCloseTo(expected.protein, 5)
    expect(linesOf('u1')).toContainEqual(expect.objectContaining({ foodId: QUESO.id, quantity: 50 }))
  })
})

// Issue 298: el desayuno confirmado de la ronda QA. La confirmación guardada no lleva `detail` y sus
// salidas salieron a nombre de la comida (para los dos), así que al editar a una persona el formulario
// parte del plan: sus kcal recalculadas no son las guardadas (430) y mandar las líneas otra vez
// restaría aguacate y jamón por segunda vez, porque lo de la comida no se devuelve mientras la otra
// persona siga confirmada.
const PAN298 = makeFood('f-pan-298', 'Pan integral', 250, 9, 45, 3, { category: 'carb' })
const JAMON298 = makeFood('f-jamon-298', 'Jamón serrano', 240, 30, 0, 13, { category: 'protein' })
const AGUACATE298 = makeFood('f-aguacate-298', 'Aguacate', 160, 2, 9, 15, { category: 'other' })
const LECHE298 = makeFood('f-leche-298', 'Leche entera', 64, 3.2, 4.8, 3.6, { category: 'other', stockMode: 'by_pack' })

function withConfirmedBreakfast() {
  const base = dayData()
  const diet = base.dietsById.get('d1')!
  const breakfast = option('Tostadas con jamón y aguacate', [
    foodItem(PAN298, 80),
    foodItem(JAMON298, 20),
    foodItem(AGUACATE298, 38),
    foodItem(LECHE298, 150),
  ])
  const withFoods = { ...diet, slots: [...diet.slots.filter((item) => item.meal !== 'breakfast'), slot('breakfast', [breakfast])] }
  const log = (userId: string, kcal: number): MealLog => ({
    userId,
    status: 'eaten',
    awaySize: null,
    macros: { kcal, protein: 24, carbs: 46, fat: 15 },
    fromPot: true,
  })
  return dayData({
    foods: [...Object.values(FOODS), PAN298, JAMON298, AGUACATE298, LECHE298],
    diets: [withFoods],
    dietsById: new Map([[withFoods.id, withFoods]]),
    stock: [pack('s-pan-298', PAN298.id, 640), pack('s-jamon-298', JAMON298.id, 120), pack('s-aguacate-298', AGUACATE298.id, 224), pack('s-leche-298', LECHE298.id, 1000)],
    confirmations: [{ date: DAY, meal: 'breakfast', missing: [], logs: [log('u1', 430), log('u2', 390)] }],
  })
}

describe('ConfirmMealPage · editar sueltos sin tocar nada (issue 298)', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-04T10:00:00'))
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h1' } })
    mocks.fetchDayData.mockResolvedValue({ data: withConfirmedBreakfast(), error: null })
    mocks.confirmMeal.mockResolvedValue({ data: [], error: null })
    mocks.replaceMealConfirmation.mockResolvedValue({ data: [], error: null })
  })

  it('«Guardar cambios» sin tocar nada no reescribe la confirmación: ni kcal ni stock', async () => {
    const user = userEvent.setup()
    const router = setup(`/comida/${DAY}/breakfast?para=u1&editar=1`)
    await screen.findAllByRole('textbox', { name: /^Jamón serrano ·/ })
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(mocks.replaceMealConfirmation).not.toHaveBeenCalled()
    expect(mocks.confirmMeal).not.toHaveBeenCalled()
  })

  it('editar de verdad sigue guardando: bajar el jamón manda el reemplazo con su línea nueva', async () => {
    const user = userEvent.setup()
    const router = setup(`/comida/${DAY}/breakfast?para=u1&editar=1`)
    const field = await screen.findAllByRole('textbox', { name: /^Jamón serrano ·/ }).then((fields) => fields[0])
    await user.clear(field)
    await user.type(field, '10')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(mocks.replaceMealConfirmation).toHaveBeenCalledTimes(1))
    const sent = mocks.replaceMealConfirmation.mock.calls[0][1]
    expect(sent.logs.map((log: MealLog) => log.userId)).toEqual(['u1'])
    expect(sent.lines).toContainEqual(expect.objectContaining({ foodId: JAMON298.id, quantity: 10, userId: 'u1' }))
    expect(sent.lines).toContainEqual(expect.objectContaining({ foodId: AGUACATE298.id, quantity: 38, userId: 'u1' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })
})
