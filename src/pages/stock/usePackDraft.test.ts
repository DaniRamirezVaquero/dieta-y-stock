import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { setGrams } from '@/lib/packDraft'
import type { ProposedPack } from '@/lib/packProposal'
import { usePackDraft } from './usePackDraft'

const pack = (grams: number): ProposedPack => ({ mealDate: '2026-12-22', meal: 'lunch', cut: null, grams, dishName: 'Lentejas con pollo' })

describe('usePackDraft', () => {
  it('devuelve la propuesta y conserva lo editado mientras la propuesta no cambia', () => {
    const { result, rerender } = renderHook(({ proposals }) => usePackDraft(proposals), { initialProps: { proposals: { a: [pack(300)] } } })
    expect(result.current.draftsOf('a')[0].grams).toBe('300')

    act(() => result.current.setDrafts('a', setGrams(result.current.draftsOf('a'), 'pack-0', '280')))
    rerender({ proposals: { a: [pack(300)] } })

    expect(result.current.draftsOf('a')[0].grams).toBe('280')
  })

  it('si cambia la propuesta, se descarta lo editado y sale la nueva', () => {
    const { result, rerender } = renderHook(({ proposals }) => usePackDraft(proposals), { initialProps: { proposals: { a: [pack(300)] } } })
    act(() => result.current.setDrafts('a', setGrams(result.current.draftsOf('a'), 'pack-0', '280')))

    rerender({ proposals: { a: [pack(500)] } })

    expect(result.current.draftsOf('a')[0].grams).toBe('500')
  })

  it('cada clave lleva sus paquetes y una desconocida no tiene ninguno', () => {
    const { result } = renderHook(() => usePackDraft({ a: [pack(1)], b: [pack(2), pack(3)] }))
    expect(result.current.draftsOf('b')).toHaveLength(2)
    expect(result.current.draftsOf('zzz')).toEqual([])
  })
})
