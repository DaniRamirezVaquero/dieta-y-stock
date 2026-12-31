import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dismissSplash, dismissSplashWhenReady, whenUncovered } from './splash'
import indexHtml from '../../index.html?raw'

function mountSplash() {
  document.body.innerHTML = '<div id="splash"><span id="hijo"></span></div><div id="root"></div>'
  return document.getElementById('splash')!
}

describe('dismissSplash', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('arranca la salida sin quitar todavía la pantalla', () => {
    const splash = mountSplash()
    dismissSplash()

    expect(splash.classList.contains('s-exit')).toBe(true)
    expect(document.getElementById('splash')).not.toBeNull()
  })

  it('la retira cuando acaba la animación del contenedor, no la de un hijo', () => {
    const splash = mountSplash()
    dismissSplash()

    document.getElementById('hijo')!.dispatchEvent(new Event('animationend', { bubbles: true }))
    expect(document.getElementById('splash')).not.toBeNull()

    splash.dispatchEvent(new Event('animationend', { bubbles: true }))
    expect(document.getElementById('splash')).toBeNull()
  })

  it('la retira por tiempo si no llega ningún animationend', () => {
    mountSplash()
    dismissSplash()

    vi.advanceTimersByTime(600)
    expect(document.getElementById('splash')).toBeNull()
  })

  it('llamarla dos veces no reinicia la salida', () => {
    const splash = mountSplash()
    dismissSplash()
    const add = vi.spyOn(splash.classList, 'add')
    dismissSplash()

    expect(add).not.toHaveBeenCalled()
  })

  it('lo que esperaba a que se descubra la app arranca con el fundido', () => {
    mountSplash()
    const run = vi.fn()
    whenUncovered(run)
    expect(run).not.toHaveBeenCalled()

    dismissSplash()
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('no falla si no hay pantalla de carga', () => {
    document.body.innerHTML = '<div id="root"></div>'
    expect(() => dismissSplash()).not.toThrow()
  })
})

describe('dismissSplashWhenReady', () => {
  const isExiting = () => document.getElementById('splash')!.classList.contains('s-exit')

  beforeEach(() => {
    vi.useFakeTimers()
    document.body.innerHTML = '<div id="splash"></div><div id="root"><main>Hoy</main></div>'
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('sale en cuanto no hay nada cargando, sin tiempo mínimo', async () => {
    dismissSplashWhenReady()
    expect(isExiting()).toBe(false)

    await vi.advanceTimersByTimeAsync(151)
    expect(isExiting()).toBe(true)
  })

  it('no sale mientras haya un esqueleto y sale cuando deja de cargar', async () => {
    document.getElementById('root')!.innerHTML = '<div role="status" data-skeleton="today"></div>'
    dismissSplashWhenReady()
    await vi.advanceTimersByTimeAsync(1000)
    expect(isExiting()).toBe(false)

    document.getElementById('root')!.innerHTML = '<main>Hoy</main>'
    await vi.advanceTimersByTimeAsync(151)
    expect(isExiting()).toBe(true)
  })

  it('un aria-busy también cuenta como cargando', async () => {
    document.getElementById('root')!.innerHTML = '<div aria-busy="true"></div>'
    dismissSplashWhenReady()
    await vi.advanceTimersByTimeAsync(1000)

    expect(isExiting()).toBe(false)
  })

  it('sale igualmente a los 4 s aunque siga cargando', async () => {
    document.getElementById('root')!.innerHTML = '<div data-skeleton="today"></div>'
    dismissSplashWhenReady()

    await vi.advanceTimersByTimeAsync(4001)
    expect(isExiting()).toBe(true)
  })

  it('cancelar la espera deja la pantalla de carga como estaba', async () => {
    const cancel = dismissSplashWhenReady()
    cancel()

    await vi.advanceTimersByTimeAsync(5000)
    expect(isExiting()).toBe(false)
  })
})

describe('scroll durante la pantalla de carga', () => {
  // La regla vive en el estilo en línea de index.html y deja de aplicar sola al retirarse #splash.
  it('index.html bloquea el desplazamiento del documento solo mientras existe #splash', () => {
    expect(indexHtml).toContain('html:has(#splash) { overflow: hidden; }')
  })
})

