import { describe, expect, it } from 'vitest'
import { finishTexts, packCount } from './mealFinish'
import type { Food } from './foods'
import type { StockItem } from './stock'

const milk = { id: 'f1', purchaseStepG: null, purchaseUnitId: 'u', units: [{ id: 'u', name: 'brick', grams: 1000 }], mercadonaProduct: null } as unknown as Food
const item = (quantity: number, openedOn: string | null = null) => ({ foodId: 'f1', quantity, openedOn }) as StockItem

describe('packCount', () => {
  it('suma los envases de los lotes cerrados y cuenta el abierto como uno', () => {
    expect(packCount([item(3000)], milk)).toEqual({ count: 3, name: 'brick' })
    expect(packCount([item(2000), item(400, '2026-11-01')], milk)?.count).toBe(3)
    expect(packCount([item(2500)], milk)?.count).toBe(3)
    expect(packCount([item(0)], milk)?.count).toBe(0)
  })

  it('sin envase conocido no hay cuenta', () => {
    expect(packCount([item(3000)], { ...milk, purchaseUnitId: null })).toBeNull()
  })
})

describe('finishTexts', () => {
  const packs = (count: number, name = 'brick') => finishTexts({ mode: 'by_pack', packs: { count, name } })

  it('«hay o no hay» pregunta si queda algo', () => {
    expect(finishTexts({ mode: 'presence', packs: null })).toMatchObject({ hint: '¿Queda algo?', button: 'No queda', state: 'No queda nada' })
  })

  it('por envases enseña cuántos quedan antes y después', () => {
    expect(packs(3)).toMatchObject({ hint: 'Quedan 3 bricks', button: 'Se acabó un brick', before: 3, state: 'Quedan 2 bricks' })
    expect(packs(2)).toMatchObject({ state: 'Queda 1 brick' })
  })

  it('avisa de que es el último, con su género', () => {
    expect(packs(1, 'bote')).toMatchObject({ hint: 'Queda 1 bote, el último', button: 'Se acabó el último', state: 'Quedan 0 botes' })
    expect(packs(1, 'lata')).toMatchObject({ hint: 'Queda 1 lata, la última', button: 'Se acabó la última' })
    expect(packs(3, 'lata').button).toBe('Se acabó una lata')
  })

  it('sin envase o con el contador a 0 no inventa un «quedan N»', () => {
    expect(finishTexts({ mode: 'by_pack', packs: null })).toMatchObject({ hint: 'Sin cuenta: falta su envase', button: 'Se acabó todo', warning: true })
    expect(packs(0)).toMatchObject({ hint: '', before: null, state: 'Se acabó' })
  })
})
