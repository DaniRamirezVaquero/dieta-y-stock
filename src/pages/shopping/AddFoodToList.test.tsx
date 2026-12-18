import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { chooseUnit } from '@/test/chooseUnit'
import { makeFood } from '@/test/dayFixtures'
import { AddFoodToList } from './AddFoodToList'

const mocks = vi.hoisted(() => ({ addShoppingExtra: vi.fn() }))
vi.mock('@/lib/shoppingExtrasData', () => ({ addShoppingExtra: mocks.addShoppingExtra }))

const MONDAY = '2026-12-07'
const naranja = makeFood('f-naranja', 'Naranja', 47, 1, 12, 0, {
  category: 'other',
  units: [{ id: 'u-malla', name: 'malla', grams: 1000 }],
  purchaseUnitId: 'u-malla',
})
const perejil = makeFood('f-perejil', 'Perejil', 36, 3, 6, 0.8, { category: 'other' })

function setup(onAdded = vi.fn().mockResolvedValue(undefined)) {
  render(<AddFoodToList householdId="h1" foods={[perejil, naranja]} listWeek={MONDAY} onAdded={onAdded} onCreateFood={vi.fn()} />)
  return { user: userEvent.setup(), onAdded }
}

async function choose(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole('button', { name: /^Alimento/ }))
  await user.click(await screen.findByRole('button', { name }))
}

beforeEach(() => {
  mocks.addShoppingExtra.mockReset()
  mocks.addShoppingExtra.mockResolvedValue({ data: null, error: null })
})

describe('AddFoodToList', () => {
  it('con la unidad de compra guarda cantidad × gramos para el lunes de la lista', async () => {
    const { user, onAdded } = setup()
    await choose(user, 'Naranja')
    const amount = screen.getByLabelText('Cantidad')
    await user.clear(amount)
    await user.type(amount, '2')
    await user.click(screen.getByRole('button', { name: 'Añadir a la lista' }))

    expect(mocks.addShoppingExtra).toHaveBeenCalledWith('h1', 'f-naranja', MONDAY, 2000)
    await waitFor(() => expect(onAdded).toHaveBeenCalled())
    expect(await screen.findByText('«Naranja · 2 malla» está en la lista.')).toBeInTheDocument()
  })

  it('la unidad va en un desplegable que abre en la de compra y conserva el número al cambiar', async () => {
    const { user } = setup()
    await choose(user, 'Naranja')
    await user.click(screen.getByRole('button', { name: /^Unidad: malla, 1\.000 g\. Cambiar unidad$/ }))
    const options = within(screen.getByRole('listbox')).getAllByRole('option')
    expect(options.map((option) => option.textContent)).toEqual(['malla1.000 g', 'Gramos (g)', 'A ojosin pesar'])
    await user.keyboard('{Escape}')
    await user.clear(screen.getByLabelText('Cantidad'))
    await user.type(screen.getByLabelText('Cantidad'), '3')
    expect(screen.getByText('= 3.000 g')).toBeInTheDocument()

    await chooseUnit(user, 'g')

    expect(screen.getByLabelText('Cantidad')).toHaveValue('3')
    expect(screen.queryByText(/^= /)).not.toBeInTheDocument()
  })

  it('«A ojo» guarda sin gramos y no pide cantidad', async () => {
    const { user } = setup()
    await choose(user, 'Perejil')
    await chooseUnit(user, 'A ojo')
    expect(screen.queryByLabelText('Cantidad')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Añadir a la lista' }))

    expect(mocks.addShoppingExtra).toHaveBeenCalledWith('h1', 'f-perejil', MONDAY, null)
    expect(await screen.findByText('«Perejil · a ojo» está en la lista.')).toBeInTheDocument()
  })

  it('una cantidad 0 da error junto al campo y no guarda', async () => {
    const { user } = setup()
    await choose(user, 'Perejil')
    const amount = screen.getByLabelText('Cantidad')
    await user.clear(amount)
    await user.type(amount, '0')
    await user.click(screen.getByRole('button', { name: 'Añadir a la lista' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Escribe una cantidad mayor que 0.')
    expect(mocks.addShoppingExtra).not.toHaveBeenCalled()
  })

  it('un fallo al guardar se dice y no recarga la lista', async () => {
    mocks.addShoppingExtra.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
    const { user, onAdded } = setup()
    await choose(user, 'Perejil')
    await user.click(screen.getByRole('button', { name: 'Añadir a la lista' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar.')
    expect(onAdded).not.toHaveBeenCalled()
  })
})
