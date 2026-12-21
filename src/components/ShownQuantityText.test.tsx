import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { ShownQuantityText } from './ShownQuantityText'

// Mejora 129 revisada (21-12-2026): unidad casera visible, gramos ocultos hasta tocarla.
describe('ShownQuantityText', () => {
  it('oculta los gramos y los enseña en un popover al tocar la unidad', async () => {
    render(<ShownQuantityText quantity={{ text: '1½ puñados', gramsText: '45 g' }} />)
    const button = screen.getByRole('button', { name: 'Ver gramos equivalentes: 1½ puñados' })
    expect(button).toHaveTextContent('1½ puñados')
    expect(button).toHaveClass('min-h-11')
    expect(screen.queryByText(/45 g/)).not.toBeInTheDocument()

    await userEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('tooltip')).toHaveTextContent('1½ puñados = 45 g')

    await userEvent.click(button)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('se cierra con Escape y tocando fuera', async () => {
    render(
      <div>
        <ShownQuantityText quantity={{ text: '1½ puñados', gramsText: '45 g' }} />
        <p>Fuera</p>
      </div>,
    )
    const button = screen.getByRole('button', { name: 'Ver gramos equivalentes: 1½ puñados' })

    await userEvent.click(button)
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    expect(button).toHaveFocus()

    await userEvent.click(button)
    expect(screen.getByRole('tooltip')).toBeInTheDocument()
    await userEvent.click(screen.getByText('Fuera'))
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('sin gramos definidos no hay botón ni equivalencia inventada', () => {
    render(<ShownQuantityText quantity={{ text: '2 puñados', gramsText: null }} />)
    expect(screen.getByText('2 puñados')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
