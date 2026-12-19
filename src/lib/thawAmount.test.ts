import { describe, expect, it } from 'vitest'
import type { StockItem } from './stock'
import { thawAmount, thawAmountDetail, thawAmountMain, pickFreezerItems } from './thawAmount'

const pack = { grams: 360, name: 'Paquete' }
const item = (id: string, quantity: number, createdAt = id): StockItem => ({ id, foodId: 'f', dishId: null, location: 'freezer', openedOn: null, listWeek: null, createdAt, quantity })

const texts = (a: ReturnType<typeof thawAmount>) => [thawAmountMain(a), thawAmountDetail(a)]

describe('thawAmount: lo justo', () => {
  it('450 g con paquetes de 360: un paquete y parte de otro, con el total y lo que queda', () => {
    const a = thawAmount(450, pack, 1080)
    expect(a).toMatchObject({ grams: 450, packs: 1, short: false })
    expect(texts(a)).toEqual(['1 paquete + 90 g', '450 g en total · quedan 630 g'])
  })
  it('un múltiplo exacto no lleva resto', () => expect(texts(thawAmount(720, pack, 1080))).toEqual(['2 paquetes', '720 g en total · quedan 360 g']))
  it('si no queda nada, no dice «quedan»', () => expect(texts(thawAmount(720, pack, 720))).toEqual(['2 paquetes', '720 g en total']))
  it('menos de un paquete: los gramos y de qué paquete', () => {
    const a = thawAmount(200, pack, 1080)
    expect(a).toMatchObject({ grams: 200, packs: 0 })
    expect(texts(a)).toEqual(['200 g', 'de un paquete de 360 g · quedan 880 g'])
  })
  it('sin paquete conocido', () => {
    const a = thawAmount(340, null, 1400)
    expect(a).toMatchObject({ grams: 340, packs: null })
    expect(texts(a)).toEqual(['340 g', 'quedan 1060 g'])
    expect(texts(thawAmount(340, null, 340))).toEqual(['340 g', null])
  })
  it('corto: saca lo que hay y lo dice', () => {
    const a = thawAmount(500, pack, 360)
    expect(a).toMatchObject({ grams: 360, packs: 1, short: true })
    expect(texts(a)).toEqual(['1 paquete', 'solo hay 360 g · hacen falta 500 g'])
  })
  it('sin paquete y corto', () => {
    const a = thawAmount(500, null, 200)
    expect(a).toMatchObject({ grams: 200, packs: null, short: true })
    expect(texts(a)).toEqual(['200 g', 'solo hay 200 g · hacen falta 500 g'])
  })
  it('holgura de 0,5 g: lo que casi llega no cuenta como corto', () => {
    expect(thawAmount(360, pack, 359.8)).toMatchObject({ grams: 359.8, packs: 1, short: false })
  })
  it('brik', () => expect(texts(thawAmount(200, { grams: 1000, name: 'Brik' }, 1000))).toEqual(['200 g', 'de un paquete de 1000 g · quedan 800 g']))
})

describe('thawAmount: ultracongelados con agua (fase 54)', () => {
  it('sin paquete: se saca el peso congelado y se dice lo útil', () => {
    const a = thawAmount(450, null, 1080, 0.83)
    expect(a).toMatchObject({ grams: 450, frozenGrams: 542 })
    expect(texts(a)).toEqual(['Saca 542 g congelados', '450 g útiles para la comida · quedan 630 g'])
  })
  it('con paquetes: los paquetes en grande y el peso congelado y útil en secundario', () => {
    const a = thawAmount(720, pack, 1080, 0.72)
    expect(texts(a)).toEqual(['2 paquetes', '1000 g congelados · 720 g útiles · quedan 360 g'])
  })
  it('sin rendimiento todo sigue igual', () => expect(thawAmount(450, pack, 1080).frozenGrams).toBeNull())
})

describe('pickFreezerItems', () => {
  it('450 g con paquetes de 360: uno entero y 90 g de otro', () => expect(pickFreezerItems([item('a', 360, '1'), item('b', 360, '2'), item('c', 360, '3')], 450)).toEqual([{ itemId: 'a', grams: 360 }, { itemId: 'b', grams: 90 }]))
  it('elige uno más antiguo si varios cubren', () => expect(pickFreezerItems([item('s1', 360, '1'), item('s2', 360, '2'), item('s3', 360, '3')], 300)).toEqual([{ itemId: 's1', grams: 300 }]))
  it('elige el que deja menos sobrante', () => expect(pickFreezerItems([item('1000-item', 1000), item('400-item', 400)], 350)).toEqual([{ itemId: '400-item', grams: 350 }]))
  it('combina envases', () => expect(pickFreezerItems([item('a', 360), item('b', 360), item('c', 360)], 720)).toEqual([{ itemId: 'a', grams: 360 }, { itemId: 'b', grams: 360 }]))
  it('usa envases de mayor a menor y solo lo necesario del último', () => expect(pickFreezerItems([item('300-item', 300), item('200-item', 200)], 400)).toEqual([{ itemId: '300-item', grams: 300 }, { itemId: '200-item', grams: 100 }]))
})
