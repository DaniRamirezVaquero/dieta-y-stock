import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '@/auth/authContext'
import type { Catalog, ImportDraft } from '@/lib/dietImport'
import { FOODS } from '@/test/dayFixtures'
import { EquivalentsReview } from './EquivalentsReview'

const mocks = vi.hoisted(() => ({ fetchStock: vi.fn(), fetchFoodSwaps: vi.fn(), saveFoodSwap: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/stock', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/stock')>()), fetchStock: mocks.fetchStock }))
vi.mock('@/lib/foodSwaps', () => ({ fetchFoodSwaps: mocks.fetchFoodSwaps, saveFoodSwap: mocks.saveFoodSwap }))

const fresh = { ...FOODS.whey, id: 'food-fresh', name: 'Espárragos', equivalenceGroup: 'g' }
const frozen = { ...FOODS.whey, id: 'food-frozen', name: 'Espárragos congelados', equivalenceGroup: 'g' }
const catalog = { foods: [fresh, frozen], dishes: [] } as unknown as Catalog
const draft = { slots: [{ foodId: 'food-fresh' }], newDishes: [], reusedDishIds: [] } as unknown as ImportDraft
const auth = { status: 'signedIn', membership: { householdId: 'h1' } } as never
const item = { id: 's', foodId: 'food-frozen', dishId: null, location: 'freezer', openedOn: null, listWeek: null, createdAt: '2026-11-01', quantity: 300 }

const show = () =>
  render(
    <AuthContext.Provider value={auth}>
      <EquivalentsReview draft={draft} catalog={catalog} />
    </AuthContext.Provider>,
  )

describe('EquivalentsReview', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchStock.mockResolvedValue({ data: [item], error: null })
    mocks.fetchFoodSwaps.mockResolvedValue({ data: [], error: null })
    mocks.saveFoodSwap.mockResolvedValue({ data: null, error: null })
  })

  it('ofrece usar lo de casa y lo guarda; quitarlo es un rechazo', async () => {
    show()
    const box = await screen.findByRole('checkbox', { name: /Usar Espárragos congelados \(congelado\) por Espárragos/ })
    await userEvent.click(box)
    expect(mocks.saveFoodSwap).toHaveBeenLastCalledWith('h1', 'food-fresh', 'food-frozen', true, 300)
    await userEvent.click(box)
    expect(mocks.saveFoodSwap).toHaveBeenLastCalledWith('h1', 'food-fresh', 'food-frozen', false, 300)
  })

  it('si falla, la casilla vuelve atrás y lo dice', async () => {
    mocks.saveFoodSwap.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
    show()
    const box = await screen.findByRole('checkbox')
    await userEvent.click(box)
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar.')
    expect(box).not.toBeChecked()
  })

  it('sin equivalente en casa, o ya rechazado, no sale nada', async () => {
    mocks.fetchFoodSwaps.mockResolvedValue({ data: [{ foodId: 'food-fresh', useFoodId: 'food-frozen', accepted: false, rejectedGrams: 300 }], error: null })
    show()
    await vi.waitFor(() => expect(mocks.fetchFoodSwaps).toHaveBeenCalled())
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })
})
