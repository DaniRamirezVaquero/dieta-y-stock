import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeProduct } from '@/test/productFixtures'
import { ExtraProducts } from './ExtraProducts'

const mocks = vi.hoisted(() => ({ addFoodProduct: vi.fn(), removeFoodProduct: vi.fn() }))
vi.mock('@/lib/foodProducts', () => ({ addFoodProduct: mocks.addFoodProduct, removeFoodProduct: mocks.removeFoodProduct }))
vi.mock('@/components/MercadonaPicker', () => ({
  MercadonaPicker: ({ onChoose }: { onChoose: (product: ReturnType<typeof makeProduct>) => void }) => (
    <button type="button" onClick={() => onChoose(makeProduct('p3', 'Pimiento asado C'))}>
      Elegir C
    </button>
  ),
}))

const other = makeProduct('p2', 'Pimiento asado B')

function setup() {
  return render(<ExtraProducts householdId="h1" foodId="f1" preferredId="p1" initial={[other]} foodName="Pimiento asado" />)
}

beforeEach(() => {
  mocks.addFoodProduct.mockReset().mockResolvedValue({ data: null, error: null })
  mocks.removeFoodProduct.mockReset().mockResolvedValue({ data: null, error: null })
})

describe('ExtraProducts', () => {
  it('enseña los productos que también sirven', () => {
    setup()
    expect(screen.getByText('Pimiento asado B')).toBeInTheDocument()
  })

  it('añade otro producto al momento', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Añadir otro producto' }))
    await userEvent.click(screen.getByRole('button', { name: 'Elegir C' }))
    expect(mocks.addFoodProduct).toHaveBeenCalledWith('h1', 'f1', 'p3')
    expect(await screen.findByText('Pimiento asado C')).toBeInTheDocument()
  })

  it('no repite el preferido ni uno que ya está', async () => {
    mocks.addFoodProduct.mockClear()
    render(<ExtraProducts householdId="h1" foodId="f1" preferredId="p3" initial={[]} foodName="Pimiento" />)
    await userEvent.click(screen.getByRole('button', { name: 'Añadir otro producto' }))
    await userEvent.click(screen.getByRole('button', { name: 'Elegir C' }))
    expect(mocks.addFoodProduct).not.toHaveBeenCalled()
  })

  it('quita uno y lo avisa si falla', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Quitar Pimiento asado B' }))
    expect(mocks.removeFoodProduct).toHaveBeenCalledWith('h1', 'f1', 'p2')
    await waitFor(() => expect(screen.queryByText('Pimiento asado B')).toBeNull())

    mocks.removeFoodProduct.mockResolvedValue({ data: null, error: { message: 'No se pudo.' } })
    setup()
    await userEvent.click(screen.getAllByRole('button', { name: 'Quitar Pimiento asado B' })[0])
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo.')
  })
})
