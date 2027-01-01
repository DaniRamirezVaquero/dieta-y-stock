import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FadePresence } from './FadePresence'

afterEach(() => vi.useRealTimers())

describe('FadePresence', () => {
  it('al irse lo que decía queda solo pintado, fuera del texto de la página, y luego se quita', () => {
    vi.useFakeTimers()
    const { container, rerender } = render(<FadePresence show>≈ 620 kcal</FadePresence>)
    rerender(<FadePresence show={false}>nada</FadePresence>)
    const span = container.firstChild as HTMLElement
    expect(screen.queryByText(/kcal|nada/)).toBeNull()
    expect(span).toHaveAttribute('data-leaving', '≈ 620 kcal')
    expect(span).toHaveAttribute('aria-hidden', 'true')
    act(() => vi.advanceTimersByTime(200))
    expect(container.firstChild).toBeNull()
  })

  it('si vuelve antes de irse del todo, enseña lo nuevo', () => {
    const { container, rerender } = render(<FadePresence show>≈ 620 kcal</FadePresence>)
    rerender(<FadePresence show={false}>nada</FadePresence>)
    rerender(<FadePresence show>≈ 700 kcal</FadePresence>)
    expect(container.firstChild).not.toHaveAttribute('data-leaving')
    expect(screen.getByText('≈ 700 kcal')).not.toHaveAttribute('aria-hidden')
  })
})
