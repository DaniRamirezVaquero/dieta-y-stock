import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DAY, dayData } from '@/test/dayData'
import { FOODS } from '@/test/dayFixtures'
import { FoodExclusionsPage } from './FoodExclusionsPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchMembers: vi.fn(),
  fetchFoods: vi.fn(),
  fetchFoodExclusions: vi.fn(),
  saveFoodExclusion: vi.fn(),
  deleteFoodExclusion: vi.fn(),
  fetchDayData: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/household', async (original) => ({ ...(await original<object>()), fetchMembers: mocks.fetchMembers }))
vi.mock('@/lib/foods', async (original) => ({ ...(await original<object>()), fetchFoods: mocks.fetchFoods }))
vi.mock('@/lib/foodExclusionsData', () => ({
  fetchFoodExclusions: mocks.fetchFoodExclusions,
  saveFoodExclusion: mocks.saveFoodExclusion,
  deleteFoodExclusion: mocks.deleteFoodExclusion,
}))
vi.mock('@/lib/today', async (original) => ({ ...(await original<object>()), fetchDayData: mocks.fetchDayData }))
vi.mock('@/lib/dates', async (original) => ({ ...(await original<object>()), todayISO: () => DAY }))

const data = () => dayData()

function open(userId = 'u1') {
  const router = createMemoryRouter([{ path: '/mas/perfil/:userId/no-como', element: <FoodExclusionsPage /> }], {
    initialEntries: [`/mas/perfil/${userId}/no-como`],
  })
  render(<RouterProvider router={router} />)
}

beforeEach(() => {
  const day = data()
  mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h', role: 'admin' } })
  mocks.fetchMembers.mockResolvedValue({ data: day.members, error: null })
  mocks.fetchFoods.mockResolvedValue({ data: day.foods, error: null })
  mocks.fetchFoodExclusions.mockResolvedValue({ data: [], error: null })
  mocks.saveFoodExclusion.mockReset().mockResolvedValue({ data: null, error: null })
  mocks.deleteFoodExclusion.mockReset().mockResolvedValue({ data: null, error: null })
  mocks.fetchDayData.mockResolvedValue({ data: day, error: null })
})

describe('FoodExclusionsPage', () => {
  it('vacía explica para qué sirve y abre la lista de alimentos', async () => {
    open()
    expect(await screen.findByText('Nada marcado')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Añadir alimento' }))
    const picker = await screen.findByRole('dialog', { name: '¿Qué no comes?' })
    expect(await within(picker).findByRole('list', { name: 'En tu dieta' })).toBeInTheDocument()
  })

  it('una proteína pide sustituto antes de guardar', async () => {
    open()
    await userEvent.click(await screen.findByRole('button', { name: 'Añadir alimento' }))
    const picker = await screen.findByRole('dialog', { name: '¿Qué no comes?' })
    await userEvent.click(await within(picker).findByRole('button', { name: new RegExp(`^${FOODS.pollo.name}`) }))
    const sheet = await screen.findByRole('dialog', { name: 'No lo como' })
    await userEvent.click(within(sheet).getByRole('button', { name: 'Guardar' }))
    expect(within(sheet).getByRole('alert')).toHaveTextContent('sin él, esos platos se quedan sin proteína')
    expect(mocks.saveFoodExclusion).not.toHaveBeenCalled()
  })

  it('lo que no es principal se guarda sin nada en su lugar', async () => {
    open()
    await userEvent.click(await screen.findByRole('button', { name: 'Añadir alimento' }))
    const picker = await screen.findByRole('dialog', { name: '¿Qué no comes?' })
    await userEvent.click(await within(picker).findByRole('button', { name: new RegExp(`^${FOODS.yogur.name}`) }))
    const sheet = await screen.findByRole('dialog', { name: 'No lo como' })
    await userEvent.click(within(sheet).getByRole('button', { name: 'Guardar' }))
    expect(mocks.saveFoodExclusion).toHaveBeenCalledWith('h', { userId: 'u1', foodId: FOODS.yogur.id, substituteFoodId: null })
  })

  it('tocar uno abre su hoja y «Vuelvo a comerlo» lo quita con «Deshacer»', async () => {
    mocks.fetchFoodExclusions.mockResolvedValue({ data: [{ userId: 'u1', foodId: FOODS.yogur.id, substituteFoodId: null }], error: null })
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ exclusions: [{ userId: 'u1', foodId: FOODS.yogur.id, substituteFoodId: null }] }), error: null })
    open()
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(FOODS.yogur.name) }))
    await userEvent.click(await screen.findByRole('button', { name: 'Vuelvo a comerlo' }))
    expect(mocks.deleteFoodExclusion).toHaveBeenCalledWith('h', 'u1', FOODS.yogur.id)
    expect(await screen.findByRole('button', { name: 'Deshacer' })).toBeInTheDocument()
  })

  it('de otra persona, quien no administra solo mira', async () => {
    mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h', role: 'member' } })
    mocks.fetchFoodExclusions.mockResolvedValue({ data: [{ userId: 'u2', foodId: FOODS.yogur.id, substituteFoodId: null }], error: null })
    open('u2')
    expect(await screen.findByRole('heading', { name: 'Lo que no come' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Añadir' })).toBeNull()
    expect(screen.queryByRole('button', { name: new RegExp(FOODS.yogur.name) })).toBeNull()
  })
})
