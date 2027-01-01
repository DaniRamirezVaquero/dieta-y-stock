import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Weekday } from '@/lib/dietLabels'
import { diet, DISHES, option, slot } from '@/lib/planTestKit'
import { resolveWeek, type PlanRecords } from '@/lib/planResolve'
import type { PlanWeek } from '@/lib/planWeek'
import { PlanPage } from './PlanPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  loadPlanWeek: vi.fn(),
  bringMeal: vi.fn(),
  savePlan: vi.fn(),
  setPersonChoices: vi.fn(),
  fetchDayData: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/plan', () => ({ bringMeal: mocks.bringMeal, savePlan: mocks.savePlan, setPersonChoices: mocks.setPersonChoices }))
vi.mock('@/lib/today', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/today')>()),
  fetchDayData: mocks.fetchDayData,
}))
vi.mock('@/lib/planWeek', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/planWeek')>()),
  loadPlanWeek: mocks.loadPlanWeek,
}))

const MONDAY = '2026-11-02'
const ok = <T,>(data: T) => ({ data, error: null })
const NAMES = ['Salmón', 'Pollo', 'Lentejas', 'Merluza', 'Arroz', 'Pasta', 'Sopa']
const DIET = diet(
  'dA',
  MONDAY,
  NAMES.map((name, index) => slot(`s-${index + 1}`, 'lunch', 1, (index + 1) as Weekday, [option(`o-${index + 1}`, name)])),
)
const EMPTY: PlanRecords = { choices: [], personChoices: [], away: [], batches: [] }
const week: PlanWeek = {
  monday: MONDAY,
  days: resolveWeek(MONDAY, [DIET], EMPTY),
  diets: [DIET],
  records: EMPTY,
  people: [
    { userId: 'u1', name: 'Daniel', person: 1 },
    { userId: 'u2', name: 'Ana', person: 2 },
  ],
  dishes: DISHES,
}

function setup() {
  render(<RouterProvider router={createMemoryRouter([{ path: '/plan', element: <PlanPage /> }], { initialEntries: [`/plan?semana=${MONDAY}`] })} />)
  return userEvent.setup()
}

const card = () => screen.getByRole('heading', { name: 'Almuerzo' }).closest<HTMLElement>('[data-slot=card]')!
async function openSheet(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: /^Más acciones: almuerzo/ }))
  await user.click(screen.getByRole('menuitem', { name: 'Traer la comida de otro día' }))
  return screen.findByRole('dialog')
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 5, 12))
  Object.values(mocks).forEach((mock) => mock.mockReset())
  localStorage.clear()
  mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h1', role: 'admin' } })
  mocks.loadPlanWeek.mockResolvedValue(ok(week))
  mocks.fetchDayData.mockResolvedValue({ data: null, error: { message: 'sin datos' } })
  mocks.bringMeal.mockResolvedValue(ok(null))
  mocks.savePlan.mockResolvedValue(ok(null))
  mocks.setPersonChoices.mockResolvedValue(ok(null))
})

describe('traer la comida de otro día', () => {
  it('la trae para la casa, la marca y «Deshacer» repone lo de antes', async () => {
    const user = setup()
    const sheet = await openSheet(user)
    expect(within(sheet).getByRole('button', { name: 'Elige un día' })).toBeDisabled()
    await user.click(within(sheet).getByRole('radio', { name: /Salmón/ }))
    expect(within(sheet).getByText('El lunes se queda como está.')).toBeInTheDocument()
    await user.click(within(sheet).getByRole('button', { name: 'Traer la del lunes' }))

    expect(mocks.bringMeal).toHaveBeenCalledWith('h1', {
      date: '2026-11-05',
      meal: 'lunch',
      fromDate: MONDAY,
      optionId: 'o-1',
      userId: null,
      leavesBatch: false,
    })
    await waitFor(() => expect(within(card()).getByText('Del lunes')).toBeInTheDocument())
    expect(within(card()).getByText('Salmón')).toBeInTheDocument()
    expect(within(card()).getByRole('button', { name: 'Volver a «Merluza»' })).toBeInTheDocument()
    expect(screen.getByText('Hoy se come lo del lunes.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(mocks.savePlan).toHaveBeenCalledWith('h1', [{ date: '2026-11-05', meal: 'lunch', optionId: null }], [])
    await waitFor(() => expect(within(card()).getByText('Merluza')).toBeInTheDocument())
    expect(within(card()).queryByText('Del lunes')).not.toBeInTheDocument()
  })

  it('«Solo yo» abre la tarjeta por personas', async () => {
    const user = setup()
    const sheet = await openSheet(user)
    await user.click(within(sheet).getByRole('radio', { name: /Salmón/ }))
    await user.click(within(sheet).getByRole('button', { name: 'Solo yo' }))
    expect(within(sheet).getByText('Ana sigue con «Merluza».')).toBeInTheDocument()
    await user.click(within(sheet).getByRole('button', { name: 'Traer la del lunes' }))
    await waitFor(() => expect(within(card()).getByRole('group', { name: /Opción de Daniel/ })).toBeInTheDocument())
    expect(mocks.bringMeal).toHaveBeenCalledWith('h1', expect.objectContaining({ userId: 'u1' }))
    expect(screen.getByText('Daniel come hoy lo del lunes.')).toBeInTheDocument()
  })

  it('mientras guarda no deja guardar otra vez', async () => {
    mocks.bringMeal.mockReturnValue(new Promise(() => {}))
    const user = setup()
    const sheet = await openSheet(user)
    await user.click(within(sheet).getByRole('radio', { name: /Salmón/ }))
    await user.dblClick(within(sheet).getByRole('button', { name: 'Traer la del lunes' }))
    expect(within(sheet).getByRole('button', { name: 'Guardando…' })).toBeDisabled()
    expect(mocks.bringMeal).toHaveBeenCalledTimes(1)
  })

  it('si no se guarda, la hoja sigue abierta con el error', async () => {
    mocks.bringMeal.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
    const user = setup()
    const sheet = await openSheet(user)
    await user.click(within(sheet).getByRole('radio', { name: /Pollo/ }))
    await user.click(within(sheet).getByRole('button', { name: 'Traer la del martes' }))
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('No se ha podido guardar.')
  })
})
