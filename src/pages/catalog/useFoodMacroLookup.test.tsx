import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FoodDraft } from '@/lib/foods'
import type { FoodCandidate } from '@/lib/foodSearch'

const { lookupFoodMacros } = vi.hoisted(() => ({ lookupFoodMacros: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/foodSearch', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/foodSearch')>()), lookupFoodMacros }))

import { useFoodMacroLookup } from './useFoodMacroLookup'

const macros = { kcal: 52, protein: 0.3, carbs: 13.8, fat: 0.2 }
const usda = (name: string): FoodCandidate => ({ source: 'usda', name, macros })
const off = (name: string): FoodCandidate => ({ source: 'off', name, macros })
const draft = (over: Partial<FoodDraft> = {}) => ({ name: 'Manzana', kcal: '', protein: '', carbs: '', fat: '', mercadonaProduct: null, ...over }) as FoodDraft
const DEBOUNCE_MS = 800

async function settle() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  lookupFoodMacros.mockReset()
})
afterEach(() => vi.useRealTimers())

describe('useFoodMacroLookup', () => {
  it('con un alimento nuevo sin macros busca tras una pausa y rellena si el resultado es claro', async () => {
    lookupFoodMacros.mockResolvedValue({ data: [usda('Manzana')], error: null })
    const onChange = vi.fn()
    const { result } = renderHook(() => useFoodMacroLookup(draft(), onChange))
    expect(lookupFoodMacros).not.toHaveBeenCalled()
    await settle()
    expect(lookupFoodMacros).toHaveBeenCalledWith('Manzana')
    expect(onChange).toHaveBeenCalledWith({ kcal: '52', protein: '0,3', carbs: '13,8', fat: '0,2' })
    expect(result.current.state).toMatchObject({ kind: 'applied', candidate: { source: 'usda' } })
  })

  it('escribir deprisa solo lanza una búsqueda, con el último nombre', async () => {
    lookupFoodMacros.mockResolvedValue({ data: [], error: null })
    const { rerender } = renderHook(({ name }) => useFoodMacroLookup(draft({ name }), vi.fn()), { initialProps: { name: 'Man' } })
    rerender({ name: 'Manz' })
    rerender({ name: 'Manzana' })
    await settle()
    expect(lookupFoodMacros).toHaveBeenCalledTimes(1)
    expect(lookupFoodMacros).toHaveBeenCalledWith('Manzana')
  })

  it.each([
    ['alimento ya guardado', { id: 'f1' }],
    ['macros escritos', { kcal: '10' }],
    ['producto de Mercadona vinculado', { mercadonaProduct: { id: '1' } as FoodDraft['mercadonaProduct'] }],
    ['nombre demasiado corto', { name: 'ab' }],
  ])('no busca con %s', async (_name, over) => {
    renderHook(() => useFoodMacroLookup(draft(over), vi.fn()))
    await settle()
    expect(lookupFoodMacros).not.toHaveBeenCalled()
  })

  it('si el resultado no es claro, ofrece elegir y no rellena', async () => {
    lookupFoodMacros.mockResolvedValue({ data: [off('Compota de manzana y plátano')], error: null })
    const onChange = vi.fn()
    const { result } = renderHook(() => useFoodMacroLookup(draft(), onChange))
    await settle()
    expect(onChange).not.toHaveBeenCalled()
    expect(result.current.state).toMatchObject({ kind: 'choose' })
    act(() => result.current.choose(off('Compota de manzana y plátano')))
    expect(onChange).toHaveBeenCalledWith({ kcal: '52', protein: '0,3', carbs: '13,8', fat: '0,2' })
  })

  it('no pisa lo que se escribe mientras buscaba', async () => {
    let resolve: (value: unknown) => void = () => {}
    lookupFoodMacros.mockReturnValue(new Promise((r) => (resolve = r)))
    const onChange = vi.fn()
    const { rerender } = renderHook(({ d }) => useFoodMacroLookup(d, onChange), { initialProps: { d: draft() } })
    await settle()
    rerender({ d: draft({ kcal: '99' }) })
    await act(async () => resolve({ data: [usda('Manzana')], error: null }))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('si se renombra mientras buscaba, descarta el resultado', async () => {
    let resolve: (value: unknown) => void = () => {}
    lookupFoodMacros.mockReturnValue(new Promise((r) => (resolve = r)))
    const onChange = vi.fn()
    const { rerender } = renderHook(({ d }) => useFoodMacroLookup(d, onChange), { initialProps: { d: draft() } })
    await settle()
    rerender({ d: draft({ name: 'Pera' }) })
    await act(async () => resolve({ data: [usda('Manzana')], error: null }))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('si el servicio falla lo dice (failed) y no toca nada', async () => {
    lookupFoodMacros.mockResolvedValue({ data: null, error: { message: 'x' } })
    const onChange = vi.fn()
    const { result } = renderHook(() => useFoodMacroLookup(draft(), onChange))
    await settle()
    expect(result.current.state.kind).toBe('failed')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('si no hay resultados lo dice (none) y no toca nada', async () => {
    lookupFoodMacros.mockResolvedValue({ data: [], error: null })
    const onChange = vi.fn()
    const { result } = renderHook(() => useFoodMacroLookup(draft(), onChange))
    await settle()
    expect(result.current.state).toEqual({ kind: 'none', name: 'Manzana' })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('el indicador de «buscando» solo sale si la búsqueda tarda (no parpadea si es rápida)', async () => {
    let resolve: (value: unknown) => void = () => {}
    lookupFoodMacros.mockReturnValue(new Promise((r) => (resolve = r)))
    const { result } = renderHook(() => useFoodMacroLookup(draft(), vi.fn()))
    await settle()
    expect(result.current.state.kind).toBe('idle')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400)
    })
    expect(result.current.state.kind).toBe('searching')
    await act(async () => resolve({ data: [], error: null }))
    expect(result.current.state.kind).toBe('none')
  })

  it('«Deshacer» devuelve los macros a como estaban antes de la propuesta y no vuelve a buscar', async () => {
    lookupFoodMacros.mockResolvedValue({ data: [usda('Manzana')], error: null })
    const onChange = vi.fn()
    const { result } = renderHook(() => useFoodMacroLookup(draft(), onChange))
    await settle()
    expect(result.current.state.kind).toBe('applied')
    act(() => result.current.undo())
    expect(onChange).toHaveBeenLastCalledWith({ kcal: '', protein: '', carbs: '', fat: '' })
    expect(result.current.state.kind).toBe('idle')
    await settle()
    expect(lookupFoodMacros).toHaveBeenCalledTimes(1)
  })

  it('«Los escribo yo» cierra la lista de elección sin rellenar', async () => {
    lookupFoodMacros.mockResolvedValue({ data: [off('Compota de manzana y plátano')], error: null })
    const onChange = vi.fn()
    const { result } = renderHook(() => useFoodMacroLookup(draft(), onChange))
    await settle()
    expect(result.current.state.kind).toBe('choose')
    act(() => result.current.dismiss())
    expect(result.current.state.kind).toBe('idle')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('si se sigue escribiendo y los macros propuestos no se han tocado, busca con el nombre completo y los sustituye', async () => {
    lookupFoodMacros.mockResolvedValueOnce({ data: [usda('Arroz')], error: null })
    lookupFoodMacros.mockResolvedValueOnce({ data: [{ source: 'usda', name: 'Arroz integral', macros: { kcal: 360, protein: 7.5, carbs: 76, fat: 2.7 } }], error: null })
    const onChange = vi.fn()
    let current = draft({ name: 'Arroz' })
    const { rerender } = renderHook(({ d }) => useFoodMacroLookup(d, onChange), { initialProps: { d: current } })
    await settle()
    current = draft({ name: 'Arroz', kcal: '52', protein: '0,3', carbs: '13,8', fat: '0,2' })
    rerender({ d: current })
    rerender({ d: { ...current, name: 'Arroz integral' } })
    await settle()
    expect(lookupFoodMacros).toHaveBeenLastCalledWith('Arroz integral')
    expect(onChange).toHaveBeenLastCalledWith({ kcal: '360', protein: '7,5', carbs: '76', fat: '2,7' })
  })

  it('si el nombre completo no da nada, deja los macros y avisa de de qué nombre eran (no los vacía)', async () => {
    lookupFoodMacros.mockResolvedValueOnce({ data: [usda('Arroz')], error: null })
    lookupFoodMacros.mockResolvedValueOnce({ data: [], error: null })
    const onChange = vi.fn()
    const first = draft({ name: 'Arroz' })
    const { result, rerender } = renderHook(({ d }) => useFoodMacroLookup(d, onChange), { initialProps: { d: first } })
    await settle()
    onChange.mockClear()
    const filled = draft({ name: 'Arroz', kcal: '52', protein: '0,3', carbs: '13,8', fat: '0,2' })
    rerender({ d: filled })
    rerender({ d: { ...filled, name: 'Arroz con verduras' } })
    await settle()
    expect(onChange).not.toHaveBeenCalled()
    expect(result.current.state).toEqual({ kind: 'stale', from: 'Arroz' })
  })

  it('si la persona tocó los macros propuestos, no se vuelve a buscar ni se pisan', async () => {
    lookupFoodMacros.mockResolvedValue({ data: [usda('Arroz')], error: null })
    const onChange = vi.fn()
    const { rerender } = renderHook(({ d }) => useFoodMacroLookup(d, onChange), { initialProps: { d: draft({ name: 'Arroz' }) } })
    await settle()
    rerender({ d: draft({ name: 'Arroz', kcal: '999', protein: '0,3', carbs: '13,8', fat: '0,2' }) })
    rerender({ d: draft({ name: 'Arroz integral', kcal: '999', protein: '0,3', carbs: '13,8', fat: '0,2' }) })
    await settle()
    expect(lookupFoodMacros).toHaveBeenCalledTimes(1)
  })

  it('no repite la búsqueda del mismo nombre al volver a quedar sin macros', async () => {
    lookupFoodMacros.mockResolvedValue({ data: [], error: null })
    const { rerender } = renderHook(({ d }) => useFoodMacroLookup(d, vi.fn()), { initialProps: { d: draft() } })
    await settle()
    rerender({ d: draft({ kcal: '1' }) })
    rerender({ d: draft() })
    await settle()
    expect(lookupFoodMacros).toHaveBeenCalledTimes(1)
  })

  describe('pending (la búsqueda aún puede rellenar los macros)', () => {
    it('es true mientras espera o busca, y false al acabar sin aplicar nada', async () => {
      lookupFoodMacros.mockResolvedValue({ data: [], error: null })
      const { result } = renderHook(() => useFoodMacroLookup(draft(), vi.fn()))
      expect(result.current.pending).toBe(true)
      await settle()
      expect(result.current.pending).toBe(false)
    })

    it('es true con un nombre aún corto (se está escribiendo)', () => {
      const { result } = renderHook(() => useFoodMacroLookup(draft({ name: 'ab' }), vi.fn()))
      expect(result.current.pending).toBe(true)
    })

    it('es false si falla el servicio', async () => {
      lookupFoodMacros.mockResolvedValue({ data: null, error: { message: 'x' } })
      const { result } = renderHook(() => useFoodMacroLookup(draft(), vi.fn()))
      await settle()
      expect(result.current.pending).toBe(false)
    })

    it('es true mientras hay que elegir y false tras «Los escribo yo»', async () => {
      lookupFoodMacros.mockResolvedValue({ data: [off('Compota de manzana y plátano')], error: null })
      const { result } = renderHook(() => useFoodMacroLookup(draft(), vi.fn()))
      await settle()
      expect(result.current.pending).toBe(true)
      act(() => result.current.dismiss())
      expect(result.current.pending).toBe(false)
    })

    it('es false tras «Deshacer»', async () => {
      lookupFoodMacros.mockResolvedValue({ data: [usda('Manzana')], error: null })
      const { result } = renderHook(() => useFoodMacroLookup(draft(), vi.fn()))
      await settle()
      act(() => result.current.undo())
      expect(result.current.pending).toBe(false)
    })

    it('es false si lo escrito a mano descartó el resultado', async () => {
      let resolve: (value: unknown) => void = () => {}
      lookupFoodMacros.mockReturnValue(new Promise((r) => (resolve = r)))
      const { result, rerender } = renderHook(({ d }) => useFoodMacroLookup(d, vi.fn()), { initialProps: { d: draft() } })
      await settle()
      rerender({ d: draft({ kcal: '99' }) })
      await act(async () => resolve({ data: [usda('Manzana')], error: null }))
      rerender({ d: draft() })
      expect(result.current.pending).toBe(false)
    })

    it.each([
      ['alimento ya guardado', { id: 'f1' }],
      ['producto de Mercadona vinculado', { mercadonaProduct: { id: '1' } as FoodDraft['mercadonaProduct'] }],
    ])('es false con %s: la búsqueda no aplica', (_name, over) => {
      const { result } = renderHook(() => useFoodMacroLookup(draft(over), vi.fn()))
      expect(result.current.pending).toBe(false)
    })
  })
})
