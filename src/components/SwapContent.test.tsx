import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SwapContent } from './SwapContent'

const title = (text: string) => <SwapContent swapKey={text}>{text}</SwapContent>
const animate = vi.fn()

const still = (reduce: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: reduce }))

afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(HTMLElement.prototype, 'offsetHeight')
  Reflect.deleteProperty(HTMLElement.prototype, 'animate')
  animate.mockReset()
})

// Un renglón o dos según el texto.
const layout = () => {
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return this.firstElementChild?.textContent === 'Tostadas con jamón' ? 40 : 20
    },
  })
  Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: animate })
}

describe('SwapContent', () => {
  it('lo viejo se va apartado de los lectores y el hueco anima su altura', async () => {
    layout()
    still(false)
    const { rerender } = render(title('Avena'))
    rerender(title('Tostadas con jamón'))
    expect(screen.getByText('Avena')).toHaveAttribute('aria-hidden', 'true')
    expect(animate).toHaveBeenCalledWith(
      [
        { height: '20px', overflow: 'clip' },
        { height: '40px', overflow: 'clip' },
      ],
      expect.objectContaining({ duration: 300 }),
    )
    await waitFor(() => expect(screen.queryByText('Avena')).toBeNull())
  })
  it('con «reducir movimiento» no anima la altura', () => {
    layout()
    still(true)
    const { rerender } = render(title('Avena'))
    rerender(title('Tostadas con jamón'))
    expect(animate).not.toHaveBeenCalled()
  })
})
