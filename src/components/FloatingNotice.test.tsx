import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FloatingNotice, NOTICE_MS } from './FloatingNotice'

const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms))

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('FloatingNotice', () => {
  it('sin mensaje deja la región viva montada y no programa nada', () => {
    const onDismiss = vi.fn()
    render(<FloatingNotice message={null} onDismiss={onDismiss} />)

    pass(NOTICE_MS * 2)

    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    expect(onDismiss).not.toHaveBeenCalled()
  })

  it('se cierra solo pasado el plazo, aunque se vuelva a pintar', () => {
    const onDismiss = vi.fn()
    const view = render(<FloatingNotice message="Hecho." onDismiss={() => onDismiss()} />)
    pass(NOTICE_MS - 1000)
    view.rerender(<FloatingNotice message="Hecho." onDismiss={() => onDismiss()} />)

    pass(1000)

    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('otro mensaje reinicia el plazo', () => {
    const onDismiss = vi.fn()
    const view = render(<FloatingNotice message="Uno." onDismiss={onDismiss} />)
    pass(NOTICE_MS - 1000)
    view.rerender(<FloatingNotice message="Dos." onDismiss={onDismiss} />)

    pass(NOTICE_MS - 1000)

    expect(onDismiss).not.toHaveBeenCalled()
  })

  it('con «Deshacer» enfocado no se cierra; al salir, sí', () => {
    const onDismiss = vi.fn()
    const onUndo = vi.fn()
    render(<FloatingNotice message="Apuntado." onDismiss={onDismiss} onUndo={onUndo} />)
    const undo = screen.getByRole('button', { name: 'Deshacer' })

    fireEvent.focus(undo)
    pass(NOTICE_MS * 2)
    expect(onDismiss).not.toHaveBeenCalled()
    fireEvent.blur(undo)
    pass(NOTICE_MS)

    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('«Deshacer» llama a quien lo puso', () => {
    const onUndo = vi.fn()
    render(<FloatingNotice message="Apuntado." onDismiss={vi.fn()} onUndo={onUndo} />)

    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))

    expect(onUndo).toHaveBeenCalledTimes(1)
  })
})
