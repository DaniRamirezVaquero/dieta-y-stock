import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SkeletonFrame } from './Skeleton'

const play = vi.fn()
const animate = vi.fn((..._args: unknown[]) => ({ pause: vi.fn(), play }))
const proto = Element.prototype as unknown as Record<string, unknown>
const original = { animate: proto.animate, getAnimations: proto.getAnimations }

beforeEach(() => {
  proto.animate = function (this: Element, ...args: unknown[]) {
    return animate(this.id, ...args)
  }
  proto.getAnimations = () => []
})
afterEach(() => {
  Object.assign(proto, original)
  document.getElementById('splash')?.remove()
  vi.clearAllMocks()
})

function Screen({ ready, children }: { ready: boolean; children?: React.ReactNode }) {
  return (
    <>
      <header id="cabecera" />
      {ready ? children : <SkeletonFrame variant="x">…</SkeletonFrame>}
    </>
  )
}
const animated = () => animate.mock.calls.map(([id]) => id)
const flush = () => Promise.resolve()

describe('entrada del contenido al irse el esqueleto', () => {
  it('anima lo que ocupa el sitio del esqueleto, no la cabecera', async () => {
    const { rerender } = render(<Screen ready={false} />)
    rerender(<Screen ready><p id="a" /><p id="b" /></Screen>)
    await flush()
    expect(animated()).toEqual(['a', 'b'])
    expect(play).toHaveBeenCalledTimes(2)
  })

  it('no repite lo que ya trae su entrada ni otro esqueleto', async () => {
    const { rerender } = render(<Screen ready={false} />)
    rerender(<Screen ready><p id="a" className="stagger-in" /><SkeletonFrame variant="y">…</SkeletonFrame></Screen>)
    await flush()
    expect(animated()).toEqual([])
  })

  it('tras cambiar de pestaña entra desde su lado, una sola vez', async () => {
    const tab = (ready: boolean) => <div data-tab-enter="forward"><Screen ready={ready}><p id="a" /></Screen></div>
    const { rerender, container } = render(tab(false))
    rerender(tab(true))
    await flush()
    expect(animate.mock.calls[0][1]).toMatchObject({ transform: ['translateX(24px)', 'none'] })
    expect(container.querySelector('[data-tab-enter]')).toBeNull()
  })

  it('espera a que la pantalla de carga deje de tapar', async () => {
    document.body.insertAdjacentHTML('afterbegin', '<div id="splash"></div>')
    const { rerender } = render(<Screen ready={false} />)
    rerender(<Screen ready><p id="a" /></Screen>)
    await flush()
    expect(animated()).toEqual(['a'])
    expect(play).not.toHaveBeenCalled()
    document.dispatchEvent(new Event('splash:uncovered'))
    expect(play).toHaveBeenCalledTimes(1)
  })

  it('salir de la pantalla mientras carga no anima nada', async () => {
    const { unmount } = render(<Screen ready={false} />)
    unmount()
    await flush()
    expect(animated()).toEqual([])
  })
})
