import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StickySaveBar } from './StickySaveBar'

describe('StickySaveBar', () => {
  it('flota sobre la barra de navegación, respetando la zona segura', () => {
    const { container } = render(
      <StickySaveBar>
        <button type="submit">Guardar</button>
      </StickySaveBar>,
    )
    const bar = container.querySelector('[data-save-bar]') as HTMLElement
    expect(bar).toHaveClass('sticky', 'z-10', 'bottom-[calc(6rem+env(safe-area-inset-bottom))]')
    expect(screen.getByRole('button', { name: 'Guardar' }).parentElement).toHaveClass('bg-card', 'shadow-flotante')
  })

  it('pinta los avisos encima, fuera del panel', () => {
    render(
      <StickySaveBar above={<p role="status">Guardado</p>}>
        <button type="submit">Guardar</button>
      </StickySaveBar>,
    )
    const panel = screen.getByRole('button', { name: 'Guardar' }).parentElement as HTMLElement
    expect(panel).not.toContainElement(screen.getByRole('status'))
  })

  it('sin nada que guardar no deja un panel vacío', () => {
    const { container } = render(<StickySaveBar above={<p role="status" />}>{false}</StickySaveBar>)
    expect(container.querySelector('.shadow-flotante')).toBeNull()
  })
})
