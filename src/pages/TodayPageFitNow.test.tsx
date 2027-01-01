import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FoodSurplus } from '@/lib/surplus'
import { DAY, dayData, PROTEIN_SHORT_PROFILES } from '@/test/dayData'
import { FOODS } from '@/test/dayFixtures'
import { TodayPage } from './TodayPage'

const mocks = vi.hoisted(() => ({
  fetchDayData: vi.fn(),
  fetchFitNowData: vi.fn(),
  saveExtraMeal: vi.fn(),
  confirmExtraMeal: vi.fn(),
  deleteExtraMeal: vi.fn(),
}))

vi.mock('@/auth/useAuth', () => ({
  useAuth: () => ({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h1', householdName: 'Casa', role: 'viewer', displayName: 'x' } }),
}))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/household', async (original) => ({ ...(await original<object>()), fetchMembers: async () => ({ data: [], error: null }), fetchInviteCode: async () => ({ data: null, error: null }) }))
vi.mock('@/lib/profiles', async (original) => ({ ...(await original<object>()), fetchMealTimes: async () => ({ data: null, error: null }) }))
vi.mock('@/lib/today', async (original) => ({ ...(await original<object>()), fetchDayData: mocks.fetchDayData }))
vi.mock('@/lib/pendingMeals', async (original) => ({ ...(await original<object>()), fetchPendingMeals: async () => ({ data: [], error: null }) }))
vi.mock('@/lib/fitNowData', async (original) => ({ ...(await original<object>()), fetchFitNowData: mocks.fetchFitNowData }))
vi.mock('@/lib/compensationData', async (original) => ({ ...(await original<object>()), markCompensationShown: async () => ({ data: null, error: null }) }))
vi.mock('@/lib/extraMealsApi', async (original) => ({
  ...(await original<object>()),
  saveExtraMeal: mocks.saveExtraMeal,
  confirmExtraMeal: mocks.confirmExtraMeal,
  deleteExtraMeal: mocks.deleteExtraMeal,
}))

const left = (foodId: string, usableG: number): [string, FoodSurplus] => [foodId, { foodId, surplusG: usableG, usableG, deadline: null, frozenG: 0, expiredOn: null }]
const FIT = { surplus: new Map([left(FOODS.pavo.id, 300)]), candidates: new Set([FOODS.pavo.id]) }
const EMPTY = { surplus: new Map<string, FoodSurplus>(), candidates: new Set<string>() }

// El desayuno saltado: de ahí salen la previsión y el aviso. Las 17:00 del día.
const skipped = { userId: 'u1', status: 'skipped', fromPot: false, macros: { kcal: 0, protein: 0, carbs: 0, fat: 0 } }
const day = () =>
  dayData({
    profiles: PROTEIN_SHORT_PROFILES,
    confirmations: [{ date: DAY, meal: 'breakfast', missing: [], logs: [skipped] }] as never,
    stock: [{ id: 's1', foodId: FOODS.pavo.id, dishId: null, location: 'fridge', openedOn: null, listWeek: null, createdAt: '2026-11-01T10:00:00Z', quantity: 300 }],
  })

function setup(url = '/') {
  render(<RouterProvider router={createMemoryRouter([{ path: '/', element: <TodayPage /> }], { initialEntries: [url] })} />)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(`${DAY}T17:00:00`))
  Object.values(mocks).forEach((mock) => mock.mockReset())
  mocks.fetchDayData.mockImplementation(async () => ({ data: day(), error: null }))
  mocks.fetchFitNowData.mockResolvedValue({ data: FIT, error: null })
  mocks.saveExtraMeal.mockResolvedValue({ data: { id: 'x1', missing: [], confirmed: false, confirmError: null }, error: null })
  mocks.confirmExtraMeal.mockResolvedValue({ data: [], error: null })
  mocks.deleteExtraMeal.mockResolvedValue({ data: null, error: null })
})
afterEach(() => vi.useRealTimers())

const openSheet = async () => {
  await userEvent.click(await screen.findByRole('button', { name: 'Qué encaja ahora' }))
  return screen.findByRole('dialog', { name: 'Qué encaja ahora' })
}

describe('Qué encaja ahora en «Hoy»', () => {
  it('el aviso de proteína enseña lo que sobra en lugar de la lista de siempre', async () => {
    setup()
    // Sale plegado: las opciones, al desplegarlo.
    const toggle = await screen.findByRole('button', { name: /Te faltan ~\d+ g de proteína/ })
    expect(screen.queryByText(/algo que sobra en casa/)).not.toBeInTheDocument()
    await userEvent.click(toggle)
    expect(await screen.findByText(/algo que sobra en casa/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Añadir .* de Pavo: .* Sobran 300 g$/ })).toBeInTheDocument()
    expect(screen.queryByText(/^(Aun así faltan|Faltan) ~/)).not.toBeInTheDocument()
    // El batido y lo de casa no valen lo mismo: cada uno dice lo que deja por cubrir.
    expect(screen.getByRole('button', { name: /^Añadir .* de Pavo: .*(Faltarían \d+ g|Ya no faltaría nada)\./ })).toBeInTheDocument()
  })

  it('en «Casa» solo quien se queda corta lleva botón', async () => {
    // La primera persona se pasa de kcal con una puntual: no se le ofrece nada.
    const big = { id: 'e1', date: DAY, time: '16:00', name: null, away: false, createdBy: null, people: [{ userId: 'u1', source: 'estimate' as const, items: [], macros: { kcal: 4000, protein: 0, carbs: 0, fat: 0 }, estimate: null, missing: [], confirmedAt: null }] }
    mocks.fetchDayData.mockImplementation(async () => ({ data: { ...day(), extraMeals: [big] }, error: null }))
    setup('/?vista=casa')
    // Plegadas, no hay botón a la vista: sale al desplegar a cada persona.
    for (const header of await screen.findAllByRole('button', { name: /comido/ })) await userEvent.click(header)
    const [button, ...others] = screen.getAllByRole('button', { name: 'Qué encaja ahora' })
    expect(others).toHaveLength(0)
    expect(within(button.closest('li')!).getAllByText('Laura').length).toBeGreaterThan(0)
  })

  it('en otro día no hay botón ni se carga nada', async () => {
    setup('/?dia=2026-11-04')
    await screen.findByText('Desayuno · 8:00')
    expect(screen.queryByRole('button', { name: 'Qué encaja ahora' })).not.toBeInTheDocument()
    expect(mocks.fetchFitNowData).not.toHaveBeenCalled()
  })

  it('sin sobrantes el aviso queda como antes', async () => {
    mocks.fetchFitNowData.mockResolvedValue({ data: EMPTY, error: null })
    setup()
    expect(await screen.findByText(/faltan ~/i)).toBeInTheDocument()
    expect(screen.queryByText(/algo que sobra en casa/)).not.toBeInTheDocument()
  })

  it('la hoja dice lo que falta y, sin sobrantes, ofrece añadir a mano', async () => {
    mocks.fetchFitNowData.mockResolvedValue({ data: EMPTY, error: null })
    setup()
    const sheet = await openSheet()
    expect(within(sheet).getByText('Hoy te faltan')).toBeInTheDocument()
    expect(within(sheet).getByText('No sobra nada que encaje')).toBeInTheDocument()
    expect(within(sheet).getByRole('link', { name: 'Añadir comida a mano' })).toBeInTheDocument()
  })

  it('con fallo de carga se puede reintentar', async () => {
    mocks.fetchFitNowData.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    setup()
    const sheet = await openSheet()
    await userEvent.click(await within(sheet).findByRole('button', { name: 'Reintentar' }))
    expect(await within(sheet).findByRole('button', { name: /de Pavo/ })).toBeInTheDocument()
  })

  it('tocar una la apunta, la confirma y «Deshacer» la borra', async () => {
    setup()
    const sheet = await openSheet()
    await userEvent.click(await within(sheet).findByRole('button', { name: /de Pavo/ }))
    expect(mocks.saveExtraMeal).toHaveBeenCalledWith(
      'h1',
      expect.objectContaining({ id: null, date: DAY, time: '17:00', name: expect.stringMatching(/^Pavo · \d+ g$/), away: false }),
      DAY,
    )
    expect(mocks.confirmExtraMeal).toHaveBeenCalledWith('h1', 'x1', 'u1')
    expect(await screen.findByText(/^Apuntado a las 17:00: \d+ g de pavo\.$/)).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(mocks.deleteExtraMeal).toHaveBeenCalledWith('h1', 'x1')
  })

  it('si no se puede confirmar, borra lo pendiente y lo dice', async () => {
    mocks.confirmExtraMeal.mockResolvedValue({ data: null, error: { message: 'x' } })
    setup()
    const sheet = await openSheet()
    await userEvent.click(await within(sheet).findByRole('button', { name: /de Pavo/ }))
    expect(mocks.deleteExtraMeal).toHaveBeenCalledWith('h1', 'x1')
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('No se ha podido apuntar')
    await act(async () => {})
  })

  // Lo apuntado vuelve en la siguiente carga, ya confirmado, hasta que se borra.
  const withApuntada = () => {
    let saved = false
    mocks.saveExtraMeal.mockImplementation(async () => {
      saved = true
      return { data: { id: 'x1', missing: [], confirmed: false, confirmError: null }, error: null }
    })
    mocks.fetchDayData.mockImplementation(async () => ({ data: { ...day(), extraMeals: saved ? [apuntada] : [] }, error: null }))
    return () => {
      saved = false
    }
  }
  const apuntada = { id: 'x1', date: DAY, time: '17:00', name: 'Pavo apuntado', away: false, createdBy: null, people: [{ userId: 'u1', source: 'estimate' as const, items: [], macros: { kcal: 100, protein: 20, carbs: 0, fat: 0 }, estimate: null, missing: [], confirmedAt: `${DAY}T17:00:00Z` }] }
  const accept = async () => {
    const sheet = await openSheet()
    await userEvent.click(await within(sheet).findByRole('button', { name: /de Pavo/ }))
  }
  const card = () => document.querySelector('[data-extra-meal="x1"]')
  const slot = () => card()?.closest('.grid') as HTMLElement

  it('lo apuntado entra abriéndose y al deshacer se recoge sin esperar a los datos', async () => {
    const remove = withApuntada()
    let done: (value: unknown) => void = () => {}
    mocks.deleteExtraMeal.mockImplementation(() => new Promise((resolve) => (done = resolve)))
    setup()
    await accept()
    await screen.findByText('Pavo apuntado')
    expect(slot()).toHaveAttribute('data-enter')
    // Con «reducir movimiento» la altura no se anima: solo queda el fundido.
    expect(slot().className).toContain('motion-reduce:[transition:opacity_150ms_ease-out]')
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(slot()).toHaveAttribute('inert')
    remove()
    await act(async () => done({ data: null, error: null }))
    await vi.waitFor(() => expect(card()).toBeNull())
  })

  it('si deshacer falla, la tarjeta vuelve', async () => {
    withApuntada()
    mocks.deleteExtraMeal.mockResolvedValue({ data: null, error: { message: 'No se ha podido borrar.' } })
    setup()
    await accept()
    await screen.findByText('Pavo apuntado')
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(await screen.findByText('No se ha podido borrar.')).toBeInTheDocument()
    expect(slot()).not.toHaveAttribute('inert')
  })

  it('las puntuales que ya estaban no se animan', async () => {
    mocks.fetchDayData.mockImplementation(async () => ({ data: { ...day(), extraMeals: [apuntada] }, error: null }))
    setup()
    await screen.findByText('Pavo apuntado')
    expect(card()!.closest('[data-enter]')).toBeNull()
  })
})
