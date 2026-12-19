import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dismissSplash, dismissSplashWhenReady, MIN_SPLASH_MS } from './splash'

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

    vi.advanceTimersByTime(2500)
    expect(document.getElementById('splash')).toBeNull()
  })

  it('llamarla dos veces no reinicia la salida', () => {
    const splash = mountSplash()
    const add = vi.spyOn(splash.classList, 'add')
    dismissSplash()
    dismissSplash()

    expect(add).toHaveBeenCalledTimes(1)
  })

  it('no falla si no hay pantalla de carga', () => {
    document.body.innerHTML = '<div id="root"></div>'
    expect(() => dismissSplash()).not.toThrow()
  })
})

describe('dismissSplashWhenReady', () => {
  const isExiting = () => document.getElementById('splash')!.classList.contains('s-exit')
  let elapsed: number

  beforeEach(() => {
    vi.useFakeTimers()
    elapsed = MIN_SPLASH_MS + 1000
    vi.spyOn(performance, 'now').mockImplementation(() => elapsed)
    document.body.innerHTML = '<div id="splash"></div><div id="root"><main>Hoy</main></div>'
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('sale cuando no hay nada cargando y ya se vio el tiempo mínimo', async () => {
    dismissSplashWhenReady()
    expect(isExiting()).toBe(false)

    await vi.advanceTimersByTimeAsync(151)
    expect(isExiting()).toBe(true)
  })

  it('espera al tiempo mínimo si la pantalla está lista antes', async () => {
    elapsed = 500
    dismissSplashWhenReady()

    await vi.advanceTimersByTimeAsync(151)
    expect(isExiting()).toBe(false)

    await vi.advanceTimersByTimeAsync(MIN_SPLASH_MS - 500 + 1)
    expect(isExiting()).toBe(true)
  })

  it('no sale mientras algo carga y sale cuando deja de cargar', async () => {
    document.getElementById('root')!.innerHTML = '<p role="status" data-loading>Cargando…</p>'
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
    document.getElementById('root')!.innerHTML = '<p data-loading>Cargando…</p>'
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
