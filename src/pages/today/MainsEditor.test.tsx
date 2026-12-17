import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MainsEditor } from './MainsEditor'

describe('MainsEditor sin principales', () => {
  // Regresión: una comida sin principales (merienda) con «+ Añadir» reventaba al leer fields[0].
  it('enseña «Añadir» y no falla cuando no hay campos', async () => {
    const onAdd = vi.fn()
    render(<MainsEditor name="Daniel" own fields={[]} textOf={() => undefined} error={null} onText={vi.fn()} onAdd={onAdd} />)
    // Sin filas no hay rótulo: «Lo que comí» sin nada debajo parece que no ha cargado.
    expect(screen.queryByText('Lo que comí')).not.toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Añadir/ }))
    expect(onAdd).toHaveBeenCalledOnce()
  })

  it('no pinta nada sin campos ni «Añadir»', () => {
    const { container } = render(
      <MainsEditor name="Daniel" own fields={[]} textOf={() => undefined} error={null} onText={vi.fn()} />,
    )
    expect(container).toBeEmptyDOMElement()
  })
})
