import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ScrapQuestion } from './ScrapQuestion'

describe('ScrapQuestion', () => {
  it('agrupa hecho, pregunta y las dos respuestas', async () => {
    const first = vi.fn()
    const second = vi.fn()
    render(<ScrapQuestion fact="Sobran 60 g." question="¿Qué haces con ellos?" first={{ label: 'Repartirlos', onClick: first }} second={{ label: 'Paquete de restos', onClick: second }} />)
    expect(screen.getByRole('group', { name: '¿Qué haces con ellos?' })).toHaveTextContent('Sobran 60 g.')
    await userEvent.click(screen.getByRole('button', { name: 'Repartirlos' }))
    await userEvent.click(screen.getByRole('button', { name: 'Paquete de restos' }))
    expect(first).toHaveBeenCalledOnce()
    expect(second).toHaveBeenCalledOnce()
  })

  it('con sujeto, lo lleva en el nombre del grupo y de los botones', () => {
    render(
      <ScrapQuestion
        fact="Quedan 2 g."
        question="¿Los tiras?"
        subject="Pollo"
        note="Se puede deshacer."
        disabled
        first={{ label: 'Sí', onClick: vi.fn() }}
        second={{ label: 'No', onClick: vi.fn() }}
      />,
    )
    expect(screen.getByRole('group', { name: '¿Los tiras? Pollo' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sí: Pollo' })).toBeDisabled()
    expect(screen.getByText('Se puede deshacer.')).toBeInTheDocument()
  })
})
