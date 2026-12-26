import { describe, expect, it, vi } from 'vitest'
import { applyNewVersions } from '@/routes/appUpdate'

function setup(controller: object | null = {}) {
  const sw = Object.assign(new EventTarget(), { controller, getRegistration: vi.fn().mockResolvedValue({ update: vi.fn() }) })
  let listener: (state: { location: { pathname: string } }) => void = () => {}
  const router = {
    state: { location: { pathname: '/' } },
    subscribe: (next: typeof listener) => {
      listener = next
      return () => {}
    },
  }
  const reload = vi.fn()
  applyNewVersions(router, sw as unknown as ServiceWorkerContainer, reload)
  return {
    sw,
    reload,
    update: () => sw.dispatchEvent(new Event('controllerchange')),
    go: (pathname: string) => listener({ location: { pathname } }),
  }
}

describe('applyNewVersions', () => {
  it('recarga enseguida si aún no se ha tocado nada', () => {
    const { update, reload } = setup()
    update()
    expect(reload).toHaveBeenCalledOnce()
  })

  it('no recarga con la primera instalación', () => {
    const { update, reload } = setup(null)
    update()
    expect(reload).not.toHaveBeenCalled()
  })

  it('ya en uso, espera a pasar a una pestaña principal', () => {
    const { update, go, reload } = setup()
    window.dispatchEvent(new Event('pointerdown'))
    update()
    go('/stock/nuevo')
    expect(reload).not.toHaveBeenCalled()
    go('/compra')
    expect(reload).toHaveBeenCalledOnce()
  })

  it('al volver a la app busca versión nueva', () => {
    const { sw } = setup()
    document.dispatchEvent(new Event('visibilitychange'))
    expect(sw.getRegistration).toHaveBeenCalled()
  })
})
