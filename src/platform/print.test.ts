import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ isNativeApp: vi.fn(), isPluginAvailable: vi.fn(), print: vi.fn() }))
vi.mock('@capacitor/core', () => ({
  Capacitor: { isPluginAvailable: mocks.isPluginAvailable },
  registerPlugin: () => ({ print: mocks.print }),
}))
vi.mock('@/platform/native', () => ({ isNativeApp: mocks.isNativeApp }))

import { PRINT_FAILED, printPage, printSupport } from './print'

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset())
  mocks.print.mockResolvedValue(undefined)
  window.print = vi.fn()
})

const inApk = (withPlugin: boolean) => {
  mocks.isNativeApp.mockReturnValue(true)
  mocks.isPluginAvailable.mockReturnValue(withPlugin)
}

describe('printSupport', () => {
  it('en el navegador imprime el navegador', () => {
    mocks.isNativeApp.mockReturnValue(false)
    expect(printSupport()).toBe('browser')
  })

  it('en un APK con el plugin imprime Android', () => {
    inApk(true)
    expect(printSupport()).toBe('native')
    expect(mocks.isPluginAvailable).toHaveBeenCalledWith('PagePrint')
  })

  it('en un APK anterior al plugin no se puede', () => {
    inApk(false)
    expect(printSupport()).toBe('outdated')
  })
})

describe('printPage', () => {
  it('en el navegador abre el diálogo del navegador', async () => {
    mocks.isNativeApp.mockReturnValue(false)
    expect((await printPage('Semana')).error).toBeNull()
    expect(window.print).toHaveBeenCalledOnce()
    expect(mocks.print).not.toHaveBeenCalled()
  })

  it('en el APK pide a Android que imprima la página con ese nombre', async () => {
    inApk(true)
    expect((await printPage('Semana')).error).toBeNull()
    expect(mocks.print).toHaveBeenCalledWith({ name: 'Semana' })
    expect(window.print).not.toHaveBeenCalled()
  })

  it('si Android no puede abrir el diálogo, devuelve el fallo sin lanzar', async () => {
    inApk(true)
    mocks.print.mockRejectedValue(new Error('print_failed'))
    expect((await printPage('Semana')).error?.message).toBe(PRINT_FAILED)
  })

  it('en un APK anterior no llama a nada y lo dice', async () => {
    inApk(false)
    expect((await printPage('Semana')).error?.message).toBe(PRINT_FAILED)
    expect(mocks.print).not.toHaveBeenCalled()
    expect(window.print).not.toHaveBeenCalled()
  })
})
