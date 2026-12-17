import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeProduct } from '@/test/productFixtures'

const mocks = vi.hoisted(() => ({ addHouseholdItem: vi.fn(), search: vi.fn() }))
vi.mock('@/lib/householdItems', () => ({ addHouseholdItem: mocks.addHouseholdItem }))
vi.mock('@/lib/mercadona', () => ({ searchMercadonaProducts: mocks.search }))

import { AddHouseholdItem } from './AddHouseholdItem'

const PAPER = makeProduct('p-papel', 'Papel higiénico')
const SOAP = makeProduct('p-jabon', 'Jabón de manos')

// Cada llamada a la RPC queda pendiente hasta que el test la resuelve.
function pendingCalls() {
  const calls: Array<(value: unknown) => void> = []
  mocks.addHouseholdItem.mockImplementation(() => new Promise((resolve) => calls.push(resolve)))
  const done = (index: number, error: string | null = null) =>
    act(async () => calls[index]({ data: error ? null : `food-${index}`, error: error ? { message: error } : null }))
  return { done }
}

const row = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) })

async function setup(onAdded = vi.fn().mockReturnValue(new Promise<void>(() => {}))) {
  render(<AddHouseholdItem householdId="h1" onAdded={onAdded} onClose={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('Buscar en Mercadona'), { target: { value: 'pa' } })
  await act(() => vi.advanceTimersByTimeAsync(300))
  return { onAdded }
}

beforeEach(() => {
  vi.useFakeTimers()
  mocks.addHouseholdItem.mockReset()
  mocks.search.mockReset()
  mocks.search.mockResolvedValue({ data: [PAPER, SOAP], error: null })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('AddHouseholdItem', () => {
  it('marca la fila antes de que responda el servidor', async () => {
    pendingCalls()
    await setup()

    fireEvent.click(row('Papel'))

    expect(row('Papel')).toHaveAttribute('aria-pressed', 'true')
  })

  it('dos toques seguidos guardan los dos y queda marcado el segundo', async () => {
    const { done } = pendingCalls()
    await setup()

    fireEvent.click(row('Papel'))
    fireEvent.click(row('Jabón'))
    expect(mocks.addHouseholdItem.mock.calls.map((call) => call[1])).toEqual(['p-papel', 'p-jabon'])

    await done(1)
    await done(0)
    expect(row('Jabón')).toHaveAttribute('aria-pressed', 'true')
    expect(row('Papel')).toHaveAttribute('aria-pressed', 'false')
  })

  it('el mismo producto en vuelo no se manda dos veces', async () => {
    pendingCalls()
    await setup()

    fireEvent.click(row('Papel'))
    fireEvent.click(row('Papel'))

    expect(mocks.addHouseholdItem).toHaveBeenCalledTimes(1)
  })

  it('si falla quita su marca y nombra el producto, sin tocar la del siguiente', async () => {
    const { done } = pendingCalls()
    await setup()

    fireEvent.click(row('Papel'))
    await done(0, 'No hemos podido guardar.')
    expect(row('Papel')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('alert')).toHaveTextContent('Papel higiénico: No hemos podido guardar.')

    fireEvent.click(row('Papel'))
    fireEvent.click(row('Jabón'))
    await done(1, 'No hemos podido guardar.')
    expect(row('Jabón')).toHaveAttribute('aria-pressed', 'true')
  })

  it('el aviso sale sin esperar a que la lista recargue', async () => {
    const { done } = pendingCalls()
    const { onAdded } = await setup()

    fireEvent.click(row('Papel'))
    await done(0)

    expect(onAdded).toHaveBeenCalledWith('food-0')
    expect(screen.getByText('«Papel higiénico» está en la lista.')).toBeInTheDocument()
  })
})
