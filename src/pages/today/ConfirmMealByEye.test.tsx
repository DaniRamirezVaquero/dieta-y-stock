import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openCards, openStock, rowAction } from '@/test/confirmChoice'
import { buildMealDetail } from '@/lib/mealDetail'
import type { MealLog } from '@/lib/mealLogs'
import { DAY, dayData } from '@/test/dayData'
import { FOODS, foodItem, makeFood, option, slot } from '@/test/dayFixtures'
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

// El desayuno del caso real: pan y jamón «por envase» y aguacate «hay / no hay», para dos.
const PAN = makeFood('f-pan-envase', 'Pan integral', 250, 9, 45, 3, {
  category: 'carb',
  stockMode: 'by_pack',
  units: [{ id: 'u-rebanada', name: 'rebanada', grams: 30 }],
  portionUnitId: 'u-rebanada',
})
const JAMON = makeFood('f-jamon', 'Jamón serrano', 240, 30, 0, 13, { category: 'protein', stockMode: 'by_pack' })
const AGUACATE = makeFood('f-aguacate', 'Aguacate', 160, 2, 9, 15, {
  category: 'other',
  stockMode: 'presence',
  units: [{ id: 'u-aguacate', name: 'aguacate', grams: 200 }],
  portionUnitId: 'u-aguacate',
})
const ACEITE = makeFood('f-aceite', 'Aceite de oliva virgen extra', 899, 0, 0, 100, {
  category: 'other',
  isStaple: true,
  units: [{ id: 'u-cucharada', name: 'cucharada', grams: 10 }],
})

// La leche del café: por envase, con stock y con kcal suficientes para ser un campo de «Lo que comió».
const LECHE = makeFood('f-leche', 'Leche Puleva Omega 3', 47, 3, 5, 2, { category: 'other', stockMode: 'by_pack' })

const PAVO = makeFood('f-pavo', 'Pavo en lonchas', 110, 22, 1, 2, { category: 'protein' })

const pack = (id: string, foodId: string, quantity: number) => ({
  id, foodId, dishId: null, location: 'fridge' as const, openedOn: '2026-11-01', listWeek: null, createdAt: '2026-11-01T10:00:00Z', quantity,
})

function withByEye(milk = false) {
  const base = dayData()
  const diet = base.dietsById.get('d1')!
  const breakfast = option('Tostada con aguacate y jamón', [foodItem(PAN, 2, { name: 'rebanada', grams: 30 }), foodItem(JAMON, 20), foodItem(AGUACATE, 50), ...(milk ? [foodItem(LECHE, 150)] : [])])
  const withFoods = { ...diet, slots: [...diet.slots.filter((item) => item.meal !== 'breakfast'), slot('breakfast', [breakfast])] }
  return dayData({
    foods: [...Object.values(FOODS), PAN, JAMON, AGUACATE, ACEITE, LECHE, PAVO],
    diets: [withFoods],
    dietsById: new Map([[withFoods.id, withFoods]]),
    stock: [pack('s-pan', PAN.id, 400), pack('s-jamon', JAMON.id, 120), pack('s-aceite', ACEITE.id, 500), pack('s-leche', LECHE.id, 7000), pack('s-pavo', PAVO.id, 200)],
    presence: new Map([[AGUACATE.id, { foodId: AGUACATE.id, inStock: true, listWeek: null }]]),
  })
}

const sentInput = () => mocks.confirmMeal.mock.calls[0][1]
const kcalOf = (index: number) => Number(screen.getAllByText(/≈ [\d.]+ kcal/)[index].textContent!.replace(/\D/g, ''))
const card = async () => {
  await openStock(userEvent.setup())
  return within(await screen.findByRole('group', { name: 'A ojo' }))
}

describe('ConfirmMealPage · todo lo «a ojo»', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-04T10:00:00'))
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h1' } })
    mocks.fetchDayData.mockResolvedValue({ data: withByEye(), error: null })
    mocks.confirmMeal.mockResolvedValue({ data: [], error: null })
    mocks.replaceMealConfirmation.mockResolvedValue({ data: [], error: null })
  })

  it('una leche por envase con stock, que ya es un campo de «Lo que comió», también ofrece «Se acabó»', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: withByEye(true), error: null })
    setup(`/comida/${DAY}/breakfast`)
    const list = await card()
    expect(list.getAllByRole('button', { name: new RegExp(`: ${LECHE.name}$`) })).toHaveLength(1)
    expect(screen.getByRole('textbox', { name: 'Leche Puleva Omega 3 · Daniel' })).toHaveValue('150')
  })

  it('la unidad de ración dice «rebanadas» en su chip y «= 60 g» debajo', async () => {
    setup(`/comida/${DAY}/breakfast`)
    await screen.findByRole('textbox', { name: 'Pan integral · Daniel' })
    const row = screen.getByRole('textbox', { name: 'Pan integral · Daniel' }).closest('li')!
    expect(row.textContent).toMatch(/rebanadas\s*= 60 g/)
  })

  it('enseña el pan y el jamón por envase y el aguacate, cada uno una vez', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/breakfast`)
    const list = await card()
    for (const food of [PAN, JAMON, AGUACATE]) {
      expect(list.getAllByRole('button', { name: new RegExp(`^(No queda|Se acabó[^:]*): ${food.name}$`) })).toHaveLength(1)
    }
    expect(screen.getByRole('textbox', { name: 'Pan integral · Daniel' })).toHaveValue('2')
    await openCards(user)
    expect(screen.getByRole('textbox', { name: 'Jamón serrano · Laura' })).toHaveValue('20')
  })

  it('pasar el pan de 2 a 3 rebanadas sube las kcal de esa persona, queda en el detalle y no toca el stock', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/breakfast`)
    await card()
    const before = kcalOf(0)
    const lauraBefore = kcalOf(1)
    const field = screen.getByRole('textbox', { name: 'Pan integral · Daniel' })
    await user.clear(field)
    await user.type(field, '3')
    await waitFor(() => expect(kcalOf(0)).toBe(before + 75))
    expect(kcalOf(1)).toBe(lauraBefore)

    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    const [daniel, laura] = sentInput().logs as MealLog[]
    expect(daniel.status).toBe('adjusted')
    expect(daniel.detail!.byEye).toEqual([{ foodId: PAN.id, userId: 'u1', grams: 90 }])
    expect(laura.detail!.byEye).toEqual([])
    expect(sentInput().lines.some((line: { foodId?: string }) => line.foodId === PAN.id)).toBe(false)
  })

  it('una cantidad que no vale impide confirmar y dice cuál', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/breakfast`)
    await card()
    const field = screen.getByRole('textbox', { name: 'Pan integral · Daniel' })
    await user.clear(field)
    await user.type(field, 'mucho')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    expect(await screen.findByText('Revisa la cantidad de Pan integral.')).toBeInTheDocument()
    expect(mocks.confirmMeal).not.toHaveBeenCalled()
  })

  it('«Se acabó» del jamón (por envase) va en finished', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/breakfast`)
    await user.click((await card()).getByRole('button', { name: /^Se acabó[^:]*: Jamón serrano$/ }))
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    expect(sentInput().finished).toEqual([JAMON.id])
  })

  it('por envase sin stock no se puede acabar, pero la cantidad sigue editable', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: { ...withByEye(), stock: [] }, error: null })
    setup(`/comida/${DAY}/breakfast`)
    const list = await card()
    expect(list.queryByRole('button', { name: /^Se acabó[^:]*: Jamón serrano$/ })).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Jamón serrano · Daniel' })).toBeInTheDocument()
  })

  it('al editar se recupera lo cambiado y lo acabado', async () => {
    const saved: MealLog = {
      userId: 'u1',
      status: 'adjusted',
      awaySize: null,
      macros: { kcal: 500, protein: 40, carbs: 50, fat: 10 },
      fromPot: false,
      detail: buildMealDetail({
        mains: new Map(),
        lines: new Map(),
        other: [],
        finished: [JAMON.id],
        byEye: [{ foodId: PAN.id, userId: 'u1', grams: 90 }],
      }),
    }
    mocks.fetchDayData.mockResolvedValue({
      data: { ...withByEye(), stock: [], confirmations: [{ date: DAY, meal: 'breakfast', missing: [], logs: [saved] }] },
      error: null,
    })
    const user = userEvent.setup()
    setup(`/comida/${DAY}/breakfast?para=u1&editar=1`)
    const list = await card()
    expect(screen.getByRole('textbox', { name: 'Pan integral · Daniel' })).toHaveValue('3')
    expect(list.getByRole('button', { name: /^Deshacer: .* Jamón serrano$/ })).toBeInTheDocument()
    // Guardar sin tocar nada no manda nada (issue 298): se toca el jamón para ver lo que se manda.
    const jamon = screen.getByRole('textbox', { name: 'Jamón serrano · Daniel' })
    await user.clear(jamon)
    await user.type(jamon, '25')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(mocks.replaceMealConfirmation).toHaveBeenCalled())
    const sent = mocks.replaceMealConfirmation.mock.calls[0][1]
    expect(sent.finished).toEqual([JAMON.id])
    expect(sent.logs[0].detail.byEye).toContainEqual({ foodId: PAN.id, userId: 'u1', grams: 90 })
  })

  it('un básico con calorías (el aceite) se añade con una cucharada, suma kcal y no sale del stock', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/breakfast`)
    await card()
    const before = kcalOf(1)
    await openCards(user)
    await user.click(screen.getByRole('button', { name: /^Añadir alimento a lo de Laura/ }))
    await user.click(await screen.findByRole('button', { name: ACEITE.name }))
    expect(screen.getByRole('textbox', { name: `${ACEITE.name} · Laura` })).toHaveValue('10')
    await waitFor(() => expect(kcalOf(1)).toBe(before + 90))

    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    const laura = (sentInput().logs as MealLog[]).find((log) => log.userId === 'u2')!
    expect(laura.detail!.added).toEqual([expect.objectContaining({ foodId: ACEITE.id, grams: 10 })])
    expect(laura.macros!.fat).toBeGreaterThan(9)
    expect(sentInput().lines.some((line: { foodId?: string }) => line.foodId === ACEITE.id)).toBe(false)
  })

  it('toda fila ofrece «Cambiar por…» desde su nombre y el añadido también «Quitar»', async () => {
    const user = userEvent.setup()
    mocks.fetchDayData.mockResolvedValue({ data: withByEye(true), error: null })
    setup(`/comida/${DAY}/breakfast`)
    await card()
    for (const food of [AGUACATE, JAMON, LECHE, PAN]) {
      const opener = screen.getByRole('button', { name: `Opciones de ${food.name} · Daniel` })
      expect(opener).toHaveAttribute('aria-haspopup', 'menu')
      await user.click(opener)
      expect(screen.getByRole('menuitem', { name: /^Cambiar por…/ })).toBeInTheDocument()
      await user.keyboard('{Escape}')
    }
    await openCards(user)
    await user.click(screen.getByRole('button', { name: /^Añadir alimento a lo de Laura/ }))
    await user.click(await screen.findByRole('button', { name: ACEITE.name }))
    await user.click(screen.getByRole('button', { name: `Opciones de ${ACEITE.name} · Laura` }))
    expect(screen.getByRole('menuitem', { name: /^Cambiar por…/ })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /^Quitar/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Más acciones de/ })).not.toBeInTheDocument()
  })

  it('cada fila lleva el «⋯» justo antes de su cantidad, en la misma columna, y el nombre es solo texto', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: withByEye(true), error: null })
    setup(`/comida/${DAY}/breakfast`)
    await card()
    const amounts = screen.getAllByRole('textbox', { name: / · Daniel$/ })
    expect(amounts.length).toBeGreaterThanOrEqual(4)
    for (const amount of amounts) {
      const food = amount.getAttribute('aria-label')!
      const button = screen.getByRole('button', { name: `Opciones de ${food}` })
      const row = amount.closest('li')!
      expect(row).toContainElement(button)
      expect(button.compareDocumentPosition(amount) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(row.querySelector('label')).not.toContainElement(button)
      expect(within(row).getByText(food.split(' · ')[0])).not.toHaveAttribute('aria-haspopup')
    }
  })

  it('cambiar el jamón (sin alternativas en la dieta) por pavo actualiza los macros y queda en el detalle', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/breakfast`)
    await card()
    const before = kcalOf(0)
    await rowAction(user, 'Jamón serrano · Daniel', 'Cambiar')
    await user.click(await screen.findByRole('button', { name: PAVO.name }))
    expect(screen.getByText('Cambiado por pavo en lonchas')).toBeInTheDocument()
    await waitFor(() => expect(kcalOf(0)).toBeLessThan(before))

    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    const daniel = (sentInput().logs as MealLog[]).find((log) => log.userId === 'u1')!
    expect(daniel.status).toBe('adjusted')
    expect(daniel.detail!.byEye).toEqual([{ foodId: JAMON.id, userId: 'u1', grams: 0 }])
    expect(daniel.detail!.added).toEqual([expect.objectContaining({ foodId: PAVO.id, replaces: `eye:${JAMON.id}:u1` })])
  })

  it('quitar una fila «a ojo» la deja en 0, resta sus kcal y se puede deshacer', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/breakfast`)
    await card()
    const before = kcalOf(0)
    await rowAction(user, 'Pan integral · Daniel', 'Quitar')
    await waitFor(() => expect(kcalOf(0)).toBe(before - 150))
    await user.click(screen.getByRole('button', { name: 'Deshacer Pan integral · Daniel' }))
    await waitFor(() => expect(kcalOf(0)).toBe(before))
    expect(screen.getByRole('textbox', { name: 'Pan integral · Daniel' })).toHaveValue('2')
  })

  it('tras quitar una principal, lo añadido entra con 1 ración y se puede igualar y volver (issue 303)', async () => {
    const data = withByEye()
    mocks.fetchDayData.mockResolvedValue({ data: { ...data, stock: [...data.stock, pack('s-huevo', FOODS.huevo.id, 720)] }, error: null })
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await openCards(user)
    await rowAction(user, `${FOODS.pollo.name} · Laura`, 'Quitar')
    await user.click(screen.getByRole('button', { name: /^Añadir alimento a lo de Laura/ }))
    await user.click(await screen.findByRole('button', { name: FOODS.huevo.name }))
    const field = screen.getByRole('textbox', { name: `${FOODS.huevo.name} · Laura` })
    expect(field).toHaveValue('1')

    await user.click(screen.getByRole('button', { name: /^Igualar la proteína de la pechuga de pollo/ }))
    await waitFor(() => expect(Number((field as HTMLInputElement).value)).toBeGreaterThan(1))
    expect(screen.getByText('Misma proteína que la pechuga de pollo que ha quitado.')).toBeInTheDocument()

    const back = screen.getByRole('button', { name: 'Volver a 1' })
    await waitFor(() => expect(back).toHaveFocus())
    await user.click(back)
    await waitFor(() => expect(field).toHaveValue('1'))
    expect(screen.getByRole('button', { name: /^Igualar la proteína/ })).toHaveFocus()
  })
})
