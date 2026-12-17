import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useOnOpenedByPerson } from './useOnOpenedByPerson'

describe('useOnOpenedByPerson', () => {
  it('un panel que viene abierto al montar no cuenta como abierto por la persona', () => {
    const onOpened = vi.fn()
    const { rerender } = renderHook(({ open }) => useOnOpenedByPerson(open, onOpened), { initialProps: { open: true } })
    rerender({ open: true })
    expect(onOpened).not.toHaveBeenCalled()
  })

  it('abrirlo después sí, una vez por apertura, y cerrado nunca', () => {
    const onOpened = vi.fn()
    const { rerender } = renderHook(({ open }) => useOnOpenedByPerson(open, onOpened), { initialProps: { open: false } })
    expect(onOpened).not.toHaveBeenCalled()
    rerender({ open: true })
    expect(onOpened).toHaveBeenCalledTimes(1)
    rerender({ open: false })
    expect(onOpened).toHaveBeenCalledTimes(1)
    rerender({ open: true })
    expect(onOpened).toHaveBeenCalledTimes(2)
  })

  it('abrir tras montar abierto y cerrar vuelve a funcionar', () => {
    const onOpened = vi.fn()
    const { rerender } = renderHook(({ open }) => useOnOpenedByPerson(open, onOpened), { initialProps: { open: true } })
    rerender({ open: false })
    rerender({ open: true })
    expect(onOpened).toHaveBeenCalledTimes(1)
  })
})
