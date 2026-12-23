import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { FinishRow } from '@/lib/mealFinish'
import { ByEyeList } from './ByEyeList'

const tomato: FinishRow = { foodId: 'f1', name: 'Tomates', finished: false, mode: 'presence', packs: null }
const milk: FinishRow = { foodId: 'f2', name: 'Leche', finished: false, mode: 'by_pack', packs: { count: 3, name: 'brick' } }

describe('ByEyeList', () => {
  it('distingue las dos preguntas y enseña el modo de cada alimento', () => {
    render(<ByEyeList rows={[tomato, milk]} onToggle={vi.fn()} />)
    expect(screen.getByText('Lo que no se pesa. Nada sale del stock hasta que confirmes.')).toBeInTheDocument()
    expect(screen.getByText('Hay o no hay')).toBeInTheDocument()
    expect(screen.getByText('Por envases')).toBeInTheDocument()
    expect(screen.getByText('¿Queda algo?')).toBeInTheDocument()
    expect(screen.getByText('Quedan 3 bricks')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'No queda: Tomates' })).toHaveTextContent('No queda')
    expect(screen.getByRole('button', { name: 'Se acabó un brick: Leche' })).toHaveTextContent('Se acabó un brick')
  })

  it('el botón avisa del alimento', async () => {
    const onToggle = vi.fn()
    render(<ByEyeList rows={[milk]} onToggle={onToggle} />)
    await userEvent.click(screen.getByRole('button', { name: 'Se acabó un brick: Leche' }))
    expect(onToggle).toHaveBeenCalledWith('f2')
  })

  it('marcada, enseña cómo queda y ofrece Deshacer', async () => {
    const onToggle = vi.fn()
    render(<ByEyeList rows={[{ ...milk, finished: true }]} onToggle={onToggle} />)
    expect(screen.getByText('Quedan 2 bricks')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer: Se acabó un brick Leche' }))
    expect(onToggle).toHaveBeenCalledWith('f2')
  })

  it('sin filas no pinta nada', () => {
    const { container } = render(<ByEyeList rows={[]} onToggle={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })
})
