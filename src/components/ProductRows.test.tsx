import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { makeProduct } from '@/test/productFixtures'
import { ProductRows } from './ProductRows'

const PRODUCTS = Array.from({ length: 8 }, (_, index) => makeProduct(String(index + 1), `Yogur ${index + 1}`))

describe('ProductRows', () => {
  it('enseña 5 y «Ver 3 más» deja el foco en la primera fila nueva', async () => {
    const user = userEvent.setup()
    render(<ProductRows products={PRODUCTS} onChoose={vi.fn()} label="En Mercadona" />)
    expect(screen.getAllByRole('listitem')).toHaveLength(5)

    await user.click(screen.getByRole('button', { name: 'Ver 3 más' }))

    expect(screen.getAllByRole('listitem')).toHaveLength(8)
    expect(screen.getByRole('button', { name: /^Yogur 6,/ })).toHaveFocus()
    expect(screen.queryByRole('button', { name: /Ver/ })).not.toBeInTheDocument()
  })

  it('con otra lista vuelve a recortar', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<ProductRows products={PRODUCTS} onChoose={vi.fn()} label="En Mercadona" />)
    await user.click(screen.getByRole('button', { name: 'Ver 3 más' }))
    rerender(<ProductRows products={PRODUCTS.slice(1)} onChoose={vi.fn()} label="En Mercadona" />)

    expect(screen.getAllByRole('listitem')).toHaveLength(5)
  })

  it('«plus» no marca nada y «check» marca el elegido', () => {
    const { rerender } = render(<ProductRows products={PRODUCTS.slice(0, 2)} onChoose={vi.fn()} label="P" selectedId="2" />)
    expect(screen.getByRole('button', { name: /^Yogur 2,/ })).toHaveAttribute('aria-pressed', 'true')

    rerender(<ProductRows products={PRODUCTS.slice(0, 2)} onChoose={vi.fn()} label="P" trailing="plus" />)
    expect(screen.getByRole('button', { name: /^Yogur 2,/ })).not.toHaveAttribute('aria-pressed')
  })
})
