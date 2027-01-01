import { act, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Fold } from './Fold'

afterEach(() => vi.useRealTimers())

describe('Fold', () => {
  it('al irse queda inerte y avisa cuando ha acabado de plegarse', () => {
    vi.useFakeTimers()
    const onGone = vi.fn()
    const { container, rerender } = render(<Fold out={false} onGone={onGone}>Fila</Fold>)
    rerender(<Fold out onGone={onGone}>Fila</Fold>)
    expect(container.firstChild).toHaveAttribute('inert')
    act(() => vi.advanceTimersByTime(619))
    expect(onGone).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1))
    expect(onGone).toHaveBeenCalledOnce()
  })

  it('si vuelve a mitad, no avisa', () => {
    vi.useFakeTimers()
    const onGone = vi.fn()
    const { rerender } = render(<Fold out onGone={onGone}>Fila</Fold>)
    act(() => vi.advanceTimersByTime(300))
    rerender(<Fold out={false} onGone={onGone}>Fila</Fold>)
    act(() => vi.advanceTimersByTime(1000))
    expect(onGone).not.toHaveBeenCalled()
  })

  it('con «reducir movimiento» la altura no se anima: salta', () => {
    const { container } = render(<Fold out>Fila</Fold>)
    expect((container.firstChild as HTMLElement).className).toContain('motion-reduce:[transition:opacity_150ms_ease-out_240ms,grid-template-rows_0s_390ms,margin_0s_390ms]')
  })
})
