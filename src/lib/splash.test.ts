import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dismissSplash } from './splash'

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
