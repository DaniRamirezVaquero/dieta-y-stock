import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ByEyeList } from './ByEyeList'

describe('ByEyeList', () => {
  it('explica que no resta del stock y no repite «a ojo» en cada fila', () => {
    render(<ByEyeList rows={[{ foodId: 'f1', name: 'Jamón', finished: false }]} onToggle={vi.fn()} />)
    expect(screen.getByText('No resta del stock. Dilo solo si se ha acabado.')).toBeInTheDocument()
    expect(screen.getByText('Jamón').textContent).toBe('Jamón')
  })

  it('«Se acabó» avisa del alimento', async () => {
    const onToggle = vi.fn()
    render(<ByEyeList rows={[{ foodId: 'f1', name: 'Jamón', finished: false }]} onToggle={onToggle} />)
    await userEvent.click(screen.getByRole('button', { name: 'Se acabó Jamón' }))
    expect(onToggle).toHaveBeenCalledWith('f1')
  })

  it('una fila acabada se tacha, lo dice y ofrece Deshacer', async () => {
    const onToggle = vi.fn()
    render(<ByEyeList rows={[{ foodId: 'f1', name: 'Jamón', finished: true }]} onToggle={onToggle} />)
    expect(screen.getByText(/· se acabó/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer Jamón' }))
    expect(onToggle).toHaveBeenCalledWith('f1')
  })

  it('sin filas no pinta nada', () => {
    const { container } = render(<ByEyeList rows={[]} onToggle={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })
})
