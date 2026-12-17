import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyText } from './clipboard'

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true })
}

describe('copyText', () => {
  afterEach(() => setClipboard(undefined))

  it('pide copiar a mano si no hay API', async () => {
    setClipboard(undefined)
    expect(await copyText('hola')).toBe('manual')
  })

  it('copia cuando hay permiso', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    setClipboard({ writeText })
    expect(await copyText('hola')).toBe('copied')
    expect(writeText).toHaveBeenCalledWith('hola')
  })

  it('pide copiar a mano si el navegador lo rechaza', async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) })
    expect(await copyText('hola')).toBe('manual')
  })
})
