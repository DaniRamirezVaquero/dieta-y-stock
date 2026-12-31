import { render, screen, within } from '@testing-library/react'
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

const open = async (label: string) => {
  await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${label}`) }))
  return screen.getByRole('dialog')
}

describe('FoodEquivalents', () => {
  beforeEach(() => fetchFoods.mockResolvedValue({ data: [fresh, frozen], error: null }))

  it('sugiere por el nombre y deja elegirlo', async () => {
    const onChange = show()
    expect(await screen.findByText(/Parece lo mismo que Espárragos congelados/)).toBeInTheDocument()
    const sheet = await open('Alimento equivalente')
    // Sin escribir no sale el catálogo entero.
    expect(within(sheet).queryByRole('button', { name: 'Espárragos congelados' })).not.toBeInTheDocument()
    expect(within(sheet).getByText('Escribe para buscar entre tus alimentos.')).toBeInTheDocument()
    await userEvent.type(within(sheet).getByLabelText('Buscar'), 'congel')
    await userEvent.click(within(sheet).getByRole('button', { name: 'Espárragos congelados' }))
    expect(onChange).toHaveBeenCalledWith({ join: 'b' })
  })

  it('no ofrece el propio alimento, ni crear ni Mercadona', async () => {
    show()
    const sheet = await open('Alimento equivalente')
    await userEvent.type(within(sheet).getByLabelText('Buscar'), 'e')
    expect(within(sheet).getByRole('button', { name: 'Espárragos congelados' })).toBeInTheDocument()
    expect(within(sheet).queryByRole('button', { name: 'Espárragos' })).not.toBeInTheDocument()
    expect(within(sheet).queryByRole('button', { name: /Crear/ })).not.toBeInTheDocument()
    expect(within(sheet).queryByText('En Mercadona')).not.toBeInTheDocument()
  })

  it('«Ninguno» deshace la elección', async () => {
    const onChange = show({ change: { join: 'b' } })
    const sheet = await open('Alimento equivalente')
    await userEvent.click(within(sheet).getByRole('button', { name: 'Ninguno' }))
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('con grupo, «Añadir otro» no ofrece los que ya están', async () => {
    const jar = { ...FOODS.whey, id: 'c', name: 'Espárragos de bote', equivalenceGroup: null }
    fetchFoods.mockResolvedValue({ data: [{ ...fresh, equivalenceGroup: 'g' }, { ...frozen, equivalenceGroup: 'g' }, jar], error: null })
    show()
    const sheet = await open('Añadir otro')
    await userEvent.type(within(sheet).getByLabelText('Buscar'), 'esp')
    expect(within(sheet).getByRole('button', { name: 'Espárragos de bote' })).toBeInTheDocument()
    expect(within(sheet).queryByRole('button', { name: 'Espárragos congelados' })).not.toBeInTheDocument()
  })

  it('con grupo, lo enseña y deja quitarlo', async () => {
    fetchFoods.mockResolvedValue({ data: [{ ...fresh, equivalenceGroup: 'g' }, { ...frozen, equivalenceGroup: 'g' }], error: null })
    const onChange = show()
    await userEvent.click(await screen.findByRole('button', { name: 'Quitar' }))
    expect(onChange).toHaveBeenCalledWith({ leave: true })
  })
})
