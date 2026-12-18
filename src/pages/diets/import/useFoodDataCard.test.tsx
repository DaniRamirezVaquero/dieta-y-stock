import { act, renderHook } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ImportDraft, NewFood } from '@/lib/dietImport'
import { foodKey } from '@/lib/foodNames'

const { searchDraftMacros, jobStart } = vi.hoisted(() => ({ searchDraftMacros: vi.fn(), jobStart: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/useFoodDataJob', () => ({ useFoodDataJob: () => ({ start: jobStart, cancel: vi.fn(), state: { phase: 'idle' }, blocked: false, available: true }) }))
vi.mock('@/lib/dietProblems', () => ({
  usedNewFoods: (draft: { newFoods: NewFood[] }) => draft.newFoods,
  findProblems: () => [],
}))
vi.mock('@/lib/dietFoodSearch', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/dietFoodSearch')>()), searchDraftMacros }))

import { useFoodDataCard } from './useFoodDataCard'

const CATALOG = { foods: [], dishes: [] }

const macros = { kcal: 52, protein: 0.3, carbs: 13.8, fat: 0.2 }
const food = (id: string, name: string): NewFood =>
  ({ id, name, kcal: '', protein: '', carbs: '', fat: '', units: [], replacement: null, origin: 'missing' }) as unknown as NewFood
const draftOf = (...newFoods: NewFood[]) => ({ newFoods }) as unknown as ImportDraft

beforeEach(() => {
  searchDraftMacros.mockReset()
  jobStart.mockReset()
})

describe('useFoodDataCard: búsqueda automática por nombre', () => {
  it('busca los alimentos nuevos sin macros, los vuelca en el borrador y lo cuenta', async () => {
    searchDraftMacros.mockResolvedValue(new Map([[foodKey('Manzana'), { macros, unitGrams: new Map() }]]))
    const onChange = vi.fn()
    const { result } = renderHook(() => useFoodDataCard(draftOf(food('a', 'Manzana')), CATALOG, onChange))
    await act(async () => {})
    expect(onChange).toHaveBeenCalledTimes(1)
    const next = onChange.mock.calls[0][0] as ImportDraft
    expect(next.newFoods[0]).toMatchObject({ kcal: '52', protein: '0,3', carbs: '13,8', fat: '0,2' })
    expect(result.current.summary).toMatchObject({ kind: 'done' })
    expect(result.current.summary?.text).toContain('USDA y Open Food Facts')
  })

  it('no repite la búsqueda de un alimento al re-renderizar con otro borrador', async () => {
    searchDraftMacros.mockResolvedValue(new Map())
    const { rerender } = renderHook(({ d }) => useFoodDataCard(d, CATALOG, vi.fn()), { initialProps: { d: draftOf(food('a', 'Manzana')) } })
    await act(async () => {})
    rerender({ d: draftOf(food('a', 'Manzana'), food('b', 'Pera')) })
    await act(async () => {})
    expect(searchDraftMacros).toHaveBeenCalledTimes(2)
    expect([...(searchDraftMacros.mock.calls[1][2] as Set<string>)]).toEqual(['a'])
  })

  it('si no encuentra nada lo dice (queda Gemini) y no toca el borrador', async () => {
    searchDraftMacros.mockResolvedValue(new Map())
    const onChange = vi.fn()
    const { result } = renderHook(() => useFoodDataCard(draftOf(food('a', 'Xyzzy')), CATALOG, onChange))
    await act(async () => {})
    expect(onChange).not.toHaveBeenCalled()
    expect(result.current.summary?.kind).toBe('empty')
    expect(result.current.summary?.text).toContain('No hemos encontrado macros en USDA ni en Open Food Facts')
  })

  it('mientras busca cuenta cuántos alimentos y al terminar vuelve a 0', async () => {
    let resolve: (value: Map<string, unknown>) => void = () => {}
    searchDraftMacros.mockReturnValue(new Promise((r) => (resolve = r)))
    const { result } = renderHook(() => useFoodDataCard(draftOf(food('a', 'Manzana'), food('b', 'Pera')), CATALOG, vi.fn()))
    await act(async () => {})
    expect(result.current.searching).toBe(2)
    await act(async () => resolve(new Map()))
    expect(result.current.searching).toBe(0)
  })

  it('«aceptar» da por revisados los propuestos y quita el aviso de «revísalos», pero no el de «no hay datos»', async () => {
    searchDraftMacros.mockResolvedValue(new Map([[foodKey('Manzana'), { macros, unitGrams: new Map() }]]))
    const { result } = renderHook(() => useFoodDataCard(draftOf(food('a', 'Manzana')), CATALOG, vi.fn()))
    await act(async () => {})
    expect(result.current.proposed.has('a')).toBe(true)

    act(() => result.current.accept())
    expect(result.current.proposed.size).toBe(0)
    expect(result.current.summary).toBeNull()
  })

  it('sin borrador no hace nada', async () => {
    renderHook(() => useFoodDataCard(null, CATALOG, vi.fn()))
    await act(async () => {})
    expect(searchDraftMacros).not.toHaveBeenCalled()
  })
})

describe('useFoodDataCard: «Completar los datos» automático', () => {
  it('armado, pide a Gemini los datos que quedan cuando acaban las búsquedas por nombre', async () => {
    let resolve: (value: Map<string, unknown>) => void = () => {}
    searchDraftMacros.mockReturnValue(new Promise((r) => (resolve = r)))
    const { result } = renderHook(() => useFoodDataCard(draftOf(food('a', 'Manzana')), CATALOG, vi.fn()))
    act(() => result.current.arm())
    await act(async () => {})
    // Mientras USDA y Open Food Facts buscan, no se gasta una petición de Gemini.
    expect(jobStart).not.toHaveBeenCalled()
    await act(async () => resolve(new Map()))
    expect(jobStart).toHaveBeenCalledTimes(1)
    expect((jobStart.mock.calls[0][0] as { name: string }[]).map((request) => request.name)).toEqual(['Manzana'])
  })

  it('se lanza una sola vez aunque el borrador cambie', async () => {
    searchDraftMacros.mockResolvedValue(new Map())
    const { result, rerender } = renderHook(({ d }) => useFoodDataCard(d, CATALOG, vi.fn()), { initialProps: { d: draftOf(food('a', 'Manzana')) } })
    act(() => result.current.arm())
    await act(async () => {})
    rerender({ d: draftOf(food('a', 'Manzana'), food('b', 'Pera')) })
    await act(async () => {})
    expect(jobStart).toHaveBeenCalledTimes(1)
  })

  it('sin armar (revisión desde copiar y pegar) no pide nada: queda la tarjeta con su botón', async () => {
    searchDraftMacros.mockResolvedValue(new Map())
    renderHook(() => useFoodDataCard(draftOf(food('a', 'Manzana')), CATALOG, vi.fn()))
    await act(async () => {})
    expect(jobStart).not.toHaveBeenCalled()
  })

  it('si lo encuentra la búsqueda por nombre, no hay nada que pedir', async () => {
    searchDraftMacros.mockResolvedValue(new Map([[foodKey('Manzana'), { macros, unitGrams: new Map() }]]))
    // Como en la página: el borrador vive en un estado que `onChange` actualiza.
    const { result } = renderHook(() => {
      const [draft, setDraft] = useState(draftOf(food('a', 'Manzana')))
      return useFoodDataCard(draft, CATALOG, setDraft)
    })
    act(() => result.current.arm())
    await act(async () => {})
    await act(async () => {})
    expect(jobStart).not.toHaveBeenCalled()
  })
})
