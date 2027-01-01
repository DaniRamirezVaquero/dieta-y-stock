import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ProposedPack } from '@/lib/packProposal'
import { usePackDraft } from './usePackDraft'

const pack = (grams: number, mealDate = '2027-01-01'): ProposedPack => ({
  mealDate,
  meal: 'lunch',
  cut: null,
  grams,
  wanted: grams,
  dishName: 'Lentejas con pollo',
})
const setup = () => renderHook(({ proposals }) => usePackDraft(proposals), { initialProps: { proposals: { a: [pack(240), pack(280, '2027-01-02')] } } })
const grams = (drafts: { grams: number }[]) => drafts.map((draft) => draft.grams)

describe('usePackDraft', () => {
  it('conserva lo editado al corregir el total, y lo descarta si cambia la propuesta', () => {
    const { result, rerender } = setup()
    act(() => void result.current.actionsOf('a', 610).setPack('pack-0', 300))
    act(() => result.current.setTotal('a', 680, 610))
    expect(grams(result.current.viewOf('a', 610).drafts)).toEqual([300, 280])
    expect(result.current.viewOf('a', 610).total).toBe(680)
    expect(result.current.viewOf('a', 610).note).toBeNull()

    rerender({ proposals: { a: [pack(500)] } })
    expect(grams(result.current.viewOf('a', 610).drafts)).toEqual([500])
    expect(result.current.viewOf('a', 610).total).toBe(610)
  })

  it('varios recortes seguidos se deshacen de una vez, con el total y los paquetes', () => {
    const { result } = setup()
    act(() => result.current.setTotal('a', 500, 610))
    act(() => result.current.setTotal('a', 480, 610))
    const view = result.current.viewOf('a', 610)
    expect(grams(view.drafts)).toEqual([240, 240])
    expect(view.note?.text).toBe('No llega para todo: se recorta el paquete del sábado.')
    expect(view.say).toBe('Compra, 480 gramos. Sobrante, 0 gramos.')

    act(() => result.current.actionsOf('a', 610).undo())
    expect(grams(result.current.viewOf('a', 610).drafts)).toEqual([240, 280])
    expect(result.current.viewOf('a', 610).total).toBe(610)
  })

  it('con dos recortados lo dice en plural', () => {
    const { result } = setup()
    act(() => result.current.setTotal('a', 100, 610))
    expect(result.current.viewOf('a', 610).note?.text).toBe('No llega para todo: se recortan 2 paquetes, empezando por el último.')
  })

  it('repartir el sobrante se puede deshacer, y el resultado se anuncia', () => {
    const { result } = setup()
    act(() => result.current.actionsOf('a', 580).spread())
    expect(grams(result.current.viewOf('a', 580).drafts)).toEqual([268, 312])
    expect(result.current.viewOf('a', 580).note?.text).toBe('60 g repartidos entre los paquetes.')
    act(() => result.current.actionsOf('a', 580).undo())
    expect(grams(result.current.viewOf('a', 580).drafts)).toEqual([240, 280])

    act(() => void result.current.actionsOf('a', 610).setPack('pack-1', 250))
    expect(result.current.viewOf('a', 610).say).toBe('sábado, 250 gramos. Sobrante, 90 gramos.')
  })

  it('cada clave lleva sus paquetes, una desconocida no tiene ninguno y se puede descartar', () => {
    const { result } = setup()
    expect(result.current.viewOf('zzz', 100).drafts).toEqual([])
    act(() => void result.current.actionsOf('a', 610).setPack('pack-0', 100))
    act(() => result.current.discard('a'))
    expect(grams(result.current.viewOf('a', 610).drafts)).toEqual([240, 280])
  })
})
