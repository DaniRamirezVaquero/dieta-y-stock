import { act, renderHook, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyFoodDraft, type FoodDraft } from '@/lib/foods'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'

const mocks = vi.hoisted(() => ({ fetchProductEan: vi.fn(), fetchOffMacros: vi.fn(), lookupByProductName: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/mercadona', () => ({ fetchProductEan: mocks.fetchProductEan }))
vi.mock('@/lib/openFoodFacts', () => ({
  fetchOffMacros: mocks.fetchOffMacros,
  OFF_NO_MACROS_MESSAGES: ['Este producto no está en Open Food Facts.'],
}))
vi.mock('@/lib/foodSearch', () => ({ lookupByProductName: mocks.lookupByProductName }))

import { useMercadonaProduct } from './useMercadonaProduct'

const BANDEJA: MercadonaProduct = {
  id: '2787', name: 'Filetes pechuga de pollo', packaging: 'Bandeja', thumbnailUrl: null, sizeFormat: 'kg', unitSize: 0.52,
  totalUnits: null, unitName: null, packSize: null, drainedWeight: null, approx: true, isPack: false, ean: null, categoryId: null,
}
const SIN_PESO: MercadonaProduct = { ...BANDEJA, id: '9', name: 'Sin peso', sizeFormat: null, unitSize: null }
const CHICKEN = { kcal: 110, protein: 23, carbs: 0, fat: 1.5 }
const NOT_IN_OFF = { data: null, error: { message: 'Este producto no está en Open Food Facts.' } }

function setup(initial: Partial<FoodDraft> = {}) {
  return renderHook(() => {
    const [draft, setDraft] = useState<FoodDraft>({ ...emptyFoodDraft(), ...initial })
    const mercadona = useMercadonaProduct(draft, (change) => setDraft((before) => ({ ...before, ...change })))
    return { draft, mercadona }
  })
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset()
  mocks.fetchProductEan.mockResolvedValue({ data: '8480000123456', error: null })
  mocks.fetchOffMacros.mockResolvedValue({ data: CHICKEN, error: null })
})

describe('useMercadonaProduct', () => {
  it('vincula el producto, pone la tienda, el nombre vacío y el formato de compra', async () => {
    const { result } = setup()
    act(() => result.current.mercadona.choose(BANDEJA))
    expect(result.current.draft).toMatchObject({ mercadonaProduct: BANDEJA, mercadonaTouched: true, store: 'mercadona', name: BANDEJA.name, purchaseUnit: 'Bandeja' })
    expect(result.current.mercadona.formatNotice).toBe('Se compra por: Bandeja (520 g)')
    await waitFor(() => expect(result.current.mercadona.macros?.kind).toBe('done'))
  })

  it('respeta el nombre escrito salvo con useProductName', async () => {
    const { result } = setup({ name: 'pollo', kcal: '1' })
    act(() => result.current.mercadona.choose(BANDEJA))
    expect(result.current.draft.name).toBe('pollo')
    act(() => result.current.mercadona.choose(BANDEJA, { useProductName: true }))
    expect(result.current.draft.name).toBe(BANDEJA.name)
  })

  it('no toca el formato de compra si ya hay unidad de compra o el producto no pesa', async () => {
    const withUnit = setup({ purchaseUnit: 'Caja', kcal: '1' })
    act(() => withUnit.result.current.mercadona.choose(BANDEJA))
    expect(withUnit.result.current.draft.purchaseUnit).toBe('Caja')
    expect(withUnit.result.current.mercadona.formatNotice).toBeNull()

    const noWeight = setup({ kcal: '1' })
    act(() => noWeight.result.current.mercadona.choose(SIN_PESO))
    expect(noWeight.result.current.draft.purchaseUnit).toBe('')
    expect(noWeight.result.current.mercadona.formatBlocker).toBe('Este producto no indica su peso.')
  })

  it('«Usar como formato de compra» añade la unidad y lo avisa', () => {
    const { result } = setup({ purchaseUnit: 'Caja', kcal: '1' })
    act(() => result.current.mercadona.choose(BANDEJA))
    act(() => result.current.mercadona.applyPurchaseFormat())
    expect(result.current.draft.purchaseUnit).toBe('Bandeja')
    expect(result.current.draft.units).toEqual([expect.objectContaining({ name: 'Bandeja', grams: '520' })])
    expect(result.current.mercadona.formatNotice).toBe('Se compra por: Bandeja (520 g)')
  })

  it('«Al peso» pide en gramos con el paso de la tienda, deja el producto como referencia y «Usar como formato» vuelve al envase (34 B)', () => {
    const { result } = setup({ kcal: '1' })
    act(() => result.current.mercadona.choose(BANDEJA))
    expect(result.current.mercadona.byWeight).toBe(false)
    act(() => result.current.mercadona.setByWeight(true))
    expect(result.current.mercadona.byWeight).toBe(true)
    expect(result.current.draft).toMatchObject({ purchaseUnit: '', purchaseStepG: '10' })
    expect(result.current.draft.mercadonaProduct?.id).toBe(BANDEJA.id)
    act(() => result.current.mercadona.setByWeight(false))
    expect(result.current.mercadona.byWeight).toBe(false)
    expect(result.current.draft).toMatchObject({ purchaseUnit: 'Bandeja', purchaseStepG: '' })
  })

  it('elegir otro producto no pisa un alimento «al peso» (34 B)', () => {
    const { result } = setup({ kcal: '1', purchaseStepG: '100' })
    act(() => result.current.mercadona.choose(BANDEJA))
    expect(result.current.draft).toMatchObject({ purchaseUnit: '', purchaseStepG: '100' })
    expect(result.current.mercadona.formatNotice).toBeNull()
    expect(result.current.mercadona.byWeight).toBe(true)
  })

  it('no trae macros solos si ya hay alguno escrito: pide confirmar y «Mantener» lo descarta', async () => {
    const { result } = setup({ kcal: '50' })
    act(() => result.current.mercadona.choose(BANDEJA))
    expect(mocks.fetchOffMacros).not.toHaveBeenCalled()
    await act(() => result.current.mercadona.bringMacros(BANDEJA))
    expect(result.current.mercadona.macros).toMatchObject({ kind: 'confirm', macros: CHICKEN })
    expect(result.current.draft.kcal).toBe('50')
    act(() => result.current.mercadona.dismissMacros())
    expect(result.current.mercadona.macros).toBeNull()
  })

  it('rellena los macros automáticamente cuando los cuatro están vacíos', async () => {
    const { result } = setup()
    act(() => result.current.mercadona.choose(BANDEJA))
    await waitFor(() => expect(result.current.mercadona.macros?.kind).toBe('done'))
    expect(result.current.draft).toMatchObject({ kcal: '110', protein: '23', carbs: '0', fat: '1,5' })
    expect(mocks.fetchOffMacros).toHaveBeenCalledWith('8480000123456')
  })

  it('usa un alimento parecido por nombre si Open Food Facts no tiene el producto', async () => {
    mocks.fetchOffMacros.mockResolvedValue(NOT_IN_OFF)
    mocks.lookupByProductName.mockResolvedValue({ query: 'pechuga de pollo', candidate: { source: 'usda', macros: CHICKEN } })
    const { result } = setup()
    act(() => result.current.mercadona.choose(BANDEJA))
    await waitFor(() => expect(result.current.mercadona.macros?.kind).toBe('done'))
    expect(result.current.mercadona.macros).toMatchObject({ approx: '«pechuga de pollo» (USDA, alimento crudo)' })
    expect(result.current.draft.kcal).toBe('110')
  })

  it('cuenta el error si tampoco hay respaldo por nombre', async () => {
    mocks.fetchOffMacros.mockResolvedValue(NOT_IN_OFF)
    mocks.lookupByProductName.mockResolvedValue(null)
    const { result } = setup()
    act(() => result.current.mercadona.choose(BANDEJA))
    await waitFor(() => expect(result.current.mercadona.macros?.kind).toBe('error'))
    expect(result.current.draft.kcal).toBe('')
  })

  it('descarta la respuesta tardía de un producto que ya no es el actual', async () => {
    let resolveEan: (value: unknown) => void = () => {}
    mocks.fetchProductEan.mockReturnValue(new Promise((resolve) => (resolveEan = resolve)))
    const { result } = setup()
    act(() => result.current.mercadona.choose(BANDEJA))
    expect(result.current.mercadona.macros?.kind).toBe('loading')
    act(() => result.current.mercadona.unlink())
    await act(async () => resolveEan({ data: '1', error: null }))
    expect(result.current.mercadona.macros).toBeNull()
    expect(result.current.draft.kcal).toBe('')
  })

  it('descarta la respuesta si el componente se desmontó', async () => {
    mocks.fetchOffMacros.mockResolvedValue(NOT_IN_OFF)
    let resolveName: (value: unknown) => void = () => {}
    mocks.lookupByProductName.mockReturnValue(new Promise((resolve) => (resolveName = resolve)))
    const onChange = vi.fn()
    const { result, unmount } = renderHook(() => useMercadonaProduct(emptyFoodDraft(), onChange))
    act(() => result.current.choose(BANDEJA))
    await waitFor(() => expect(mocks.lookupByProductName).toHaveBeenCalled())
    onChange.mockClear()
    unmount()
    await act(async () => resolveName({ query: 'pollo', candidate: { source: 'usda', macros: CHICKEN } }))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('unlink quita el producto y limpia avisos y macros', async () => {
    const { result } = setup()
    act(() => result.current.mercadona.choose(BANDEJA))
    await waitFor(() => expect(result.current.mercadona.macros?.kind).toBe('done'))
    act(() => result.current.mercadona.unlink())
    expect(result.current.draft.mercadonaProduct).toBeNull()
    expect(result.current.draft.mercadonaTouched).toBe(true)
    expect(result.current.mercadona.macros).toBeNull()
    expect(result.current.mercadona.formatNotice).toBeNull()
  })
})
