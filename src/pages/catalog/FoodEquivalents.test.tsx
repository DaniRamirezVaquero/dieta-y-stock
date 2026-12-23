import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '@/auth/authContext'
import { FOODS } from '@/test/dayFixtures'
import { FoodEquivalents } from './FoodEquivalents'

const { fetchFoods } = vi.hoisted(() => ({ fetchFoods: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/foods', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/foods')>()), fetchFoods }))

const fresh = { ...FOODS.whey, id: 'a', name: 'Espárragos', equivalenceGroup: null }
const frozen = { ...FOODS.whey, id: 'b', name: 'Espárragos congelados', equivalenceGroup: null }
const auth = { status: 'signedIn', membership: { householdId: 'h1' } } as never

const show = (props: Partial<Parameters<typeof FoodEquivalents>[0]> = {}) => {
  const onChange = vi.fn()
  render(
    <AuthContext.Provider value={auth}>
      <FoodEquivalents foodId="a" name="Espárragos" change={null} onChange={onChange} {...props} />
    </AuthContext.Provider>,
  )
  return onChange
}

describe('FoodEquivalents', () => {
  beforeEach(() => fetchFoods.mockResolvedValue({ data: [fresh, frozen], error: null }))

  it('sugiere por el nombre y deja elegirlo', async () => {
    const onChange = show()
    expect(await screen.findByText(/Parece lo mismo que Espárragos congelados/)).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('Alimento equivalente'), 'b')
    expect(onChange).toHaveBeenCalledWith({ join: 'b' })
  })

  it('con grupo, lo enseña y deja quitarlo', async () => {
    fetchFoods.mockResolvedValue({ data: [{ ...fresh, equivalenceGroup: 'g' }, { ...frozen, equivalenceGroup: 'g' }], error: null })
    const onChange = show()
    await userEvent.click(await screen.findByRole('button', { name: 'Quitar' }))
    expect(onChange).toHaveBeenCalledWith({ leave: true })
  })
})
