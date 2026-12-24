import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reloadOnStaleChunk } from './staleChunks'

describe('reloadOnStaleChunk', () => {
  beforeEach(() => window.sessionStorage.clear())

  it('recarga una vez y no entra en bucle si vuelve a fallar enseguida', () => {
    const reload = vi.fn()
    const stop = reloadOnStaleChunk(reload)
    window.dispatchEvent(new Event('vite:preloadError'))
    window.dispatchEvent(new Event('vite:preloadError'))
    stop()
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
