import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RebalanceLine } from './RebalanceLine'

const lines = [{ userId: 'u1', name: 'Daniel', moves: [{ meal: 'snack' as const, from: 364, to: 345 }, { meal: 'dinner' as const, from: 616, to: 590 }] }]

afterEach(() => vi.unstubAllGlobals())

describe('RebalanceLine', () => {
  it('junta las comidas en una frase', () => {
    render(<RebalanceLine lines={lines} named={false} />)
    expect(screen.getByRole('status')).toHaveTextContent('Para cuadrar el día, la merienda pasa de 364 a 345 kcal y la cena, de 616 a 590.')
  })

  it('en «Casa» dice de quién son', () => {
    render(<RebalanceLine lines={lines} named />)
    expect(screen.getByRole('status')).toHaveTextContent('la merienda de Daniel pasa')
  })

  it('con «reducir movimiento» se abre sin esperar', async () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia
    const { rerender } = render(<RebalanceLine lines={[]} named={false} />)
    rerender(<RebalanceLine lines={lines} named={false} />)
    await waitFor(() => expect(screen.getByRole('status')).toBeInTheDocument(), { timeout: 60 })
  })
})
