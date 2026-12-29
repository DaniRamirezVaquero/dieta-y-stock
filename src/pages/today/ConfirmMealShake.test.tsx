import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import type { MealConfirmation, MealLog } from '@/lib/mealLogs'
import type { DayData } from '@/lib/today'
import { choose } from '@/test/confirmChoice'
import { DANIEL_PROFILE, DAY, dayData, LAURA_PROFILE } from '@/test/dayData'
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

// Con tanta proteína por cubrir, el día pide batido en la merienda de Daniel.
const profiles = [{ ...DANIEL_PROFILE, proteinGPerKg: 4, shakeEnabled: true, shakeFoodId: FOODS.whey.id }, LAURA_PROFILE]
const shake = buildDayView(dayData({ profiles }), DAY).people[0].portions!.shake!
const KEY = `shake:${FOODS.whey.id}:u1`

const autoLog: MealLog = {
  userId: 'u1',
  status: 'eaten',
  awaySize: null,
  macros: { kcal: 100, protein: 5, carbs: 10, fat: 3 },
  autoConfirmed: true,
}

function setup(url: string, log?: MealLog, { others = [], ...data }: Partial<DayData> & { others?: MealConfirmation[] } = {}) {
  const confirmations = [...others, ...(log ? [{ date: DAY, meal: 'snack' as const, missing: [], logs: [log] }] : [])]
  mocks.fetchDayData.mockResolvedValue({ data: dayData({ profiles, confirmations, ...data }), error: null })
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>Pantalla Hoy</p> },
      { path: '/comida/:date/:meal', element: <ConfirmMealPage /> },
    ],
    { initialEntries: [url] },
  )
  render(<RouterProvider router={router} />)
}

// Guardar una edición sin tocar nada no manda nada (issue 298): cuando el caso mira lo que se
// manda al guardar, se toca antes el yogur de la merienda.
async function touchSnack(user: ReturnType<typeof userEvent.setup>) {
  const field = await screen.findByRole('textbox', { name: /^Yogur natural ·/ })
  await user.clear(field)
  await user.type(field, '100')
}

async function saved(mock: ReturnType<typeof vi.fn>, button: RegExp) {
  await userEvent.click(await screen.findByRole('button', { name: button }))
  await waitFor(() => expect(mock).toHaveBeenCalled())
  const sent = mock.mock.calls[0][1] as { logs: MealLog[]; lines: Array<{ foodId?: string; quantity: number }> }
  return {
    log: sent.logs.find((item) => item.userId === 'u1')!,
    whey: sent.lines.filter((line) => line.foodId === FOODS.whey.id),
  }
}

describe('ConfirmMealPage · el batido solo cuenta si se marca (fase 46)', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${DAY}T22:00:00`))
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h1' } })
    mocks.confirmMeal.mockResolvedValue({ data: [], error: null })
    mocks.replaceMealConfirmation.mockResolvedValue({ data: [], error: null })
  })

  it('«Lo he tomado» (?batido=1) abre la edición con el batido contado y lo guarda como tomado', async () => {
    setup(`/comida/${DAY}/snack?para=yo&editar=1&batido=1`, autoLog)
    expect(await screen.findByText('Batido incluido. Guarda para apuntarlo.')).toBeInTheDocument()
    const { log, whey } = await saved(mocks.replaceMealConfirmation, /^Guardar con el batido/)
    expect(whey).toEqual([expect.objectContaining({ quantity: shake.grams })])
    expect(log.detail!.lines[KEY]).toBe(shake.grams)
    expect(log.status).toBe('eaten')
  })

  it('el aviso del batido (?batido=1 sin ?editar) edita si la comida ya se apuntó sola', async () => {
    setup(`/comida/${DAY}/snack?para=u1&batido=1`, autoLog)
    const { log } = await saved(mocks.replaceMealConfirmation, /^Guardar con el batido/)
    expect(log.detail!.lines[KEY]).toBe(shake.grams)
    expect(mocks.confirmMeal).not.toHaveBeenCalled()
  })

  it('el aviso del batido sin nada apuntado abre la confirmación normal, con el batido', async () => {
    setup(`/comida/${DAY}/snack?para=u1&batido=1`)
    const { log } = await saved(mocks.confirmMeal, /^Confirmar/)
    expect(log.detail!.lines[KEY]).toBe(shake.grams)
  })

  // El aviso llega a la hora de esa persona, que puede ser antes de la hora por defecto de la comida.
  it.each([
    ['el aviso del batido', `/comida/${DAY}/snack?para=u1&batido=1`, undefined, /^Confirmar/],
    ['una comida apuntada sola', `/comida/${DAY}/snack?para=u1&editar=1`, autoLog, /^Guardar cambios/],
  ] as const)('%s se abre aunque aún no sea la hora por defecto', async (_name, url, log, button) => {
    vi.setSystemTime(new Date(`${DAY}T09:00:00`))
    setup(url, log)
    expect(await screen.findByRole('button', { name: button })).toBeInTheDocument()
  })

  it('sin venir del aviso, antes de hora sigue sin poder confirmarse', async () => {
    vi.setSystemTime(new Date(`${DAY}T09:00:00`))
    setup(`/comida/${DAY}/snack?para=u1`)
    expect(await screen.findByText(/Podrás confirmarla desde las/)).toBeInTheDocument()
  })

  const withLine = (grams: number): MealLog => ({
    userId: 'u1',
    status: 'adjusted',
    awaySize: null,
    macros: autoLog.macros,
    detail: { v: 1, mains: {}, lines: { [KEY]: grams }, other: [], added: [], finished: [], byEye: [] },
  })

  it('un aviso tocado tarde, con el batido ya tomado en otra comida, no apunta otro', async () => {
    const atLunch: MealConfirmation = { date: DAY, meal: 'lunch', missing: [], logs: [withLine(shake.grams)] }
    setup(`/comida/${DAY}/snack?para=u1&batido=1`, autoLog, { others: [atLunch] })
    await touchSnack(userEvent.setup())
    const { log } = await saved(mocks.replaceMealConfirmation, /^Guardar cambios/)
    expect(log.detail!.lines[KEY] ?? 0).toBe(0)
  })

  it('un aviso tocado tarde, con el batido ya tomado en esta comida, respeta los gramos guardados', async () => {
    const grams = shake.grams + 10
    setup(`/comida/${DAY}/snack?para=u1&batido=1`, withLine(grams))
    await touchSnack(userEvent.setup())
    const { log } = await saved(mocks.replaceMealConfirmation, /^Guardar cambios/)
    expect(log.detail!.lines[KEY]).toBe(grams)
    expect(screen.queryByText(/incluido\. Guarda para apuntarlo/)).not.toBeInTheDocument()
  })

  it('si al final se marca «Fuera», ya no anuncia el batido', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/snack?para=yo&editar=1&batido=1`, autoLog)
    await choose(user, 'Daniel', 'away')
    expect(screen.queryByText(/incluido\. Guarda para apuntarlo/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeInTheDocument()
  })

  it('editar una comida apuntada sola sin pedirlo no cuela el batido', async () => {
    setup(`/comida/${DAY}/snack?para=yo&editar=1`, autoLog)
    await touchSnack(userEvent.setup())
    const { log, whey } = await saved(mocks.replaceMealConfirmation, /^Guardar cambios/)
    expect(whey.reduce((sum, line) => sum + line.quantity, 0)).toBe(0)
    expect(log.detail!.lines[KEY]).toBe(0)
  })

  it('confirmar a mano con el batido deja constancia de que se tomó, aunque no se toque', async () => {
    setup(`/comida/${DAY}/snack?para=yo`)
    const { log } = await saved(mocks.confirmMeal, /^Confirmar/)
    expect(log.detail!.lines[KEY]).toBe(shake.grams)
  })

  it('si ya consta tomado en otra comida del día, esta no lo apunta otra vez ni cuenta sus macros', async () => {
    const atLunch: MealConfirmation = {
      date: DAY,
      meal: 'lunch',
      missing: [],
      logs: [
        {
          userId: 'u1',
          status: 'adjusted',
          awaySize: null,
          macros: autoLog.macros,
          detail: { v: 1, mains: {}, lines: { [KEY]: shake.grams }, other: [], added: [], finished: [], byEye: [] },
        },
      ],
    }
    setup(`/comida/${DAY}/snack?para=yo`)
    const withShake = (await saved(mocks.confirmMeal, /^Confirmar/)).log
    cleanup()
    mocks.confirmMeal.mockClear()
    setup(`/comida/${DAY}/snack?para=yo`, undefined, { others: [atLunch] })
    const { log, whey } = await saved(mocks.confirmMeal, /^Confirmar/)
    expect(whey).toEqual([])
    expect(log.detail?.lines[KEY]).toBeUndefined()
    expect(log.status).toBe('eaten')
    expect(withShake.macros!.protein - log.macros!.protein).toBeCloseTo((shake.grams * FOODS.whey.protein) / 100, 0)
  })

  it('cambiar «¿Cómo fue?» y volver no cuela el batido que no se había marcado', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/snack?para=yo&editar=1`, autoLog)
    await choose(user, 'Daniel', 'away')
    await choose(user, 'Daniel', 'eaten')
    await touchSnack(user)
    const { log, whey } = await saved(mocks.replaceMealConfirmation, /^Guardar cambios/)
    expect(whey.reduce((sum, line) => sum + line.quantity, 0)).toBe(0)
    expect(log.detail!.lines[KEY]).toBe(0)
  })

  it('con un batido «a ojo» (sin salida del stock), «Lo he tomado» también lo deja apuntado', async () => {
    const foods = Object.values(FOODS).map((food) => (food.id === FOODS.whey.id ? { ...food, stockMode: 'by_pack' as const } : food))
    setup(`/comida/${DAY}/snack?para=yo&editar=1&batido=1`, autoLog, { foods })
    const { log, whey } = await saved(mocks.replaceMealConfirmation, /^Guardar con el batido/)
    expect(whey).toEqual([])
    expect(log.detail!.lines[KEY]).toBe(shake.grams)
  })

  it('bajar el batido en «Sale del stock» baja también la proteína registrada', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/snack?para=yo`)
    const full = (await saved(mocks.confirmMeal, /^Confirmar/)).log
    cleanup()
    mocks.confirmMeal.mockClear()
    setup(`/comida/${DAY}/snack?para=yo`)
    const field = await screen.findByRole('textbox', { name: new RegExp(`^${FOODS.whey.name}`) })
    await user.clear(field)
    await user.type(field, '20')
    const { log, whey } = await saved(mocks.confirmMeal, /^Confirmar/)
    expect(whey).toEqual([expect.objectContaining({ quantity: 20 })])
    expect(log.detail!.lines[KEY]).toBe(20)
    expect(full.macros!.protein - log.macros!.protein).toBeCloseTo(((shake.grams - 20) * FOODS.whey.protein) / 100, 0)
  })
})
