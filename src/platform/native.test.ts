import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  isNativePlatform: vi.fn(),
  addListener: vi.fn(),
  minimizeApp: vi.fn(),
}))
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: mocks.isNativePlatform } }))
vi.mock('@capacitor/app', () => ({ App: { addListener: mocks.addListener, minimizeApp: mocks.minimizeApp } }))

import { isNativeApp, registerBackButton } from './native'

type BackHandler = (event: { canGoBack: boolean }) => void

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset())
})

describe('isNativeApp', () => {
  it('refleja lo que dice Capacitor', () => {
    mocks.isNativePlatform.mockReturnValue(true)
    expect(isNativeApp()).toBe(true)
    mocks.isNativePlatform.mockReturnValue(false)
    expect(isNativeApp()).toBe(false)
  })
})

describe('registerBackButton', () => {
  it('en la web no registra nada', () => {
    mocks.isNativePlatform.mockReturnValue(false)
    registerBackButton()
    expect(mocks.addListener).not.toHaveBeenCalled()
  })

  it('en el APK vuelve en el historial si se puede', () => {
    mocks.isNativePlatform.mockReturnValue(true)
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {})
    registerBackButton()
    const handler = mocks.addListener.mock.calls[0][1] as BackHandler
    handler({ canGoBack: true })
    expect(back).toHaveBeenCalled()
    expect(mocks.minimizeApp).not.toHaveBeenCalled()
    back.mockRestore()
  })

  it('en la primera pantalla minimiza la app', () => {
    mocks.isNativePlatform.mockReturnValue(true)
    registerBackButton()
    const handler = mocks.addListener.mock.calls[0][1] as BackHandler
    handler({ canGoBack: false })
    expect(mocks.minimizeApp).toHaveBeenCalled()
  })
})
