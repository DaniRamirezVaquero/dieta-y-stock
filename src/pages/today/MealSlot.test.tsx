import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MealSlot } from './MealSlot'

const animate = vi.fn()
const still = (reduce: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: reduce }))

// La tarjeta quitada es más baja.
const layout = () => {
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return this.textContent?.startsWith('quitada') ? 40 : 200
    },
  })
  Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: animate })
}

const slot = (lightKey: string, dropped: boolean, view = 'u1') => (
  <MealSlot
    view={view}
    lightKey={lightKey}
    dropped={dropped}
    render={(switched) => <p>{`${dropped ? 'quitada' : 'normal'} ${lightKey}${switched ? ' cambiada' : ''}`}</p>}
  />
)
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(HTMLElement.prototype, 'offsetHeight')
  Reflect.deleteProperty(HTMLElement.prototype, 'animate')
  animate.mockReset()
})

describe('MealSlot', () => {
  it('al quitar la comida espera 160 ms al aviso y luego anima la altura sin desmontar su sitio', async () => {
    vi.useFakeTimers()
    still(false)
    layout()
    const { rerender, container } = render(slot('', false))
    const place = container.firstElementChild
    rerender(slot('u1', true))
    expect(screen.getByText('normal')).toBeInTheDocument()
    await wait(160)
    expect(screen.getByText('quitada u1 cambiada')).toBeInTheDocument()
    expect(container.firstElementChild).toBe(place)
    expect(animate).toHaveBeenCalledWith(
      [
        { height: '200px', overflow: 'clip' },
        { height: '40px', overflow: 'clip' },
      ],
      expect.objectContaining({ duration: 300 }),
    )
  })

  it('al deshacer no espera, también a mitad de la espera', async () => {
    vi.useFakeTimers()
    still(false)
    const { rerender } = render(slot('', false))
    rerender(slot('u1', true))
    await wait(100)
    rerender(slot('', false))
    expect(screen.getByText('normal')).toBeInTheDocument()
    await wait(200)
    expect(screen.getByText('normal')).toBeInTheDocument()
  })

  it('al cambiar de vista no espera', () => {
    still(false)
    const { rerender } = render(slot('', false))
    rerender(slot('u2', false, 'u1,u2'))
    expect(screen.getByText('normal u2')).toBeInTheDocument()
  })

  it('con «reducir movimiento» cambia de golpe, sin animar la altura', () => {
    still(true)
    layout()
    const { rerender } = render(slot('', false))
    rerender(slot('u1', true))
    expect(screen.getByText('quitada u1 cambiada')).toBeInTheDocument()
    expect(animate).not.toHaveBeenCalled()
  })
})
