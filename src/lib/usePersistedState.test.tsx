import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { asBoolean, isNumber, isString, listOf, oneOf, usePersistedState } from './usePersistedState'

describe('usePersistedState', () => {
  beforeEach(() => sessionStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('devuelve el valor inicial cuando no hay nada guardado', () => {
    const { result } = renderHook(() => usePersistedState('default', 'inicio'))
    expect(result.current[0]).toBe('inicio')
  })

  it('recupera el valor tras desmontar y comprueba el JSON guardado', () => {
    const first = renderHook(() => usePersistedState('persist', 'inicio'))
    act(() => first.result.current[1]('guardado'))
    first.unmount()
    expect(sessionStorage.getItem('app:persist')).toBe('"guardado"')
    const second = renderHook(() => usePersistedState('persist', 'inicio'))
    expect(second.result.current[0]).toBe('guardado')
  })

  it('acumula dos actualizaciones funcionales consecutivas', () => {
    const { result } = renderHook(() => usePersistedState('updates', 0))
    act(() => {
      result.current[1]((prev) => prev + 1)
      result.current[1]((prev) => prev + 1)
    })
    expect(result.current[0]).toBe(2)
  })

  it('elimina el JSON inválido y devuelve el valor inicial', () => {
    sessionStorage.setItem('app:invalid', '{')
    const { result } = renderHook(() => usePersistedState('invalid', 'inicio'))
    expect(result.current[0]).toBe('inicio')
    expect(sessionStorage.getItem('app:invalid')).toBeNull()
  })

  it('elimina el valor rechazado y usa el parse aceptado', () => {
    sessionStorage.setItem('app:reject', '"incorrecto"')
    const rejected = renderHook(() => usePersistedState('reject', 'inicio', { parse: () => undefined }))
    expect(rejected.result.current[0]).toBe('inicio')
    expect(sessionStorage.getItem('app:reject')).toBeNull()

    sessionStorage.setItem('app:accept', '2')
    const accepted = renderHook(() => usePersistedState('accept', 0, {
      parse: (raw) => typeof raw === 'number' ? raw * 3 : undefined,
    }))
    expect(accepted.result.current[0]).toBe(6)
  })

  it('un parse que lanza no se traga: es un fallo del código, no del almacenamiento', () => {
    sessionStorage.setItem('app:parse-error', '1')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const parse = () => {
      throw new Error('valor no procesable')
    }
    expect(() => renderHook(() => usePersistedState('parse-error', 0, { parse }))).toThrow('valor no procesable')
  })

  it('no reescribe lo leído al montar', () => {
    sessionStorage.setItem('app:read', '1')
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    renderHook(() => usePersistedState('read', 0))
    expect(setItem).not.toHaveBeenCalled()
  })

  it('sigue funcionando si sessionStorage lanza errores', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('inaccesible') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('inaccesible') })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('inaccesible') })
    const { result } = renderHook(() => usePersistedState('unavailable', 'inicio'))
    expect(result.current[0]).toBe('inicio')
    expect(() => act(() => result.current[1]('nuevo'))).not.toThrow()
    expect(result.current[0]).toBe('nuevo')
  })

  it('con JSON corrupto y sin poder borrarlo, usa el valor inicial', () => {
    sessionStorage.setItem('app:broken', '{')
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('inaccesible') })
    const { result } = renderHook(() => usePersistedState('broken', 'inicio'))
    expect(result.current[0]).toBe('inicio')
  })

  it('mantiene aislados los valores de distintas claves', () => {
    const first = renderHook(() => usePersistedState('first', 'a'))
    const second = renderHook(() => usePersistedState('second', 'b'))
    act(() => first.result.current[1]('cambio'))
    expect(second.result.current[0]).toBe('b')
    expect(sessionStorage.getItem('app:second')).toBeNull()
  })
})

describe('validadores de lo guardado', () => {
  it('asBoolean solo acepta booleanos', () => {
    expect(asBoolean(true)).toBe(true)
    expect(asBoolean(false)).toBe(false)
    expect(asBoolean('true')).toBeUndefined()
  })
  it('oneOf solo acepta los valores dados', () => {
    const scope = oneOf(['week', 'diet'] as const)
    expect(scope('week')).toBe('week')
    expect(scope('mes')).toBeUndefined()
  })
  it('listOf exige una lista con todos sus elementos válidos', () => {
    expect(listOf(isString)(['a', 'b'])).toEqual(['a', 'b'])
    expect(listOf(isString)(['a', 1])).toBeUndefined()
    expect(listOf(isNumber)([1, 2])).toEqual([1, 2])
    expect(listOf(isNumber)([1, Number.NaN])).toBeUndefined()
    expect(listOf(isString)('a')).toBeUndefined()
  })
})
