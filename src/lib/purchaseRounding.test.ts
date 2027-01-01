import { describe, expect, it } from 'vitest'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import { FOODS, makeFood } from '@/test/dayFixtures'
import { purchaseAmountParts, purchaseAmountText, purchaseFormat, roundPurchase } from './purchaseRounding'

const lata = { id: 'u-lata', name: 'lata', grams: 52 }
const atun = makeFood('f-atun', 'Atún', 106, 25, 0, 1, { units: [lata], purchaseUnitId: 'u-lata' })
const carne = makeFood('f-carne', 'Pollo', 110, 23, 0, 1, { store: 'butcher' })

const baseProduct: MercadonaProduct = {
  id: 'p1', name: 'Arroz', packaging: 'Paquete', thumbnailUrl: null, sizeFormat: 'kg', unitSize: 1, totalUnits: null,
  unitName: null, packSize: null, drainedWeight: null, approx: false, isPack: false, ean: null, categoryId: null,
}
const withProduct = (product: MercadonaProduct, extra = {}) => ({ ...FOODS.arroz, mercadonaProduct: product, ...extra })

describe('purchaseFormat', () => {
  it('sin formato propio, el envase del producto de Mercadona vinculado', () => {
    const arroz = withProduct(baseProduct)
    expect(purchaseFormat(arroz)).toEqual({ kind: 'unit', grams: 1000, name: 'Paquete' })
    expect(roundPurchase(75, arroz)).toEqual({ grams: 1000, units: 1, unitName: 'Paquete' })
    expect(roundPurchase(1500, arroz)).toEqual({ grams: 2000, units: 2, unitName: 'Paquete' })
  })

  it('«al peso» (fase 34 B): con producto vinculado, pide en gramos y no por envase', () => {
    const arroz = withProduct(baseProduct, { purchaseStepG: 100 })
    expect(roundPurchase(75, arroz)).toEqual({ grams: 100, units: null, unitName: null })
    expect(roundPurchase(1500, arroz)).toEqual({ grams: 1500, units: null, unitName: null })
  })

  it('el formato propio gana al envase del producto', () => {
    expect(purchaseFormat(withProduct(baseProduct, { purchaseStepG: 250 }))).toEqual({ kind: 'step', stepG: 250 })
    const caja = { id: 'u-caja', name: 'caja', grams: 500 }
    expect(purchaseFormat(withProduct(baseProduct, { units: [caja], purchaseUnitId: 'u-caja' }))).toEqual({
      kind: 'unit', grams: 500, name: 'caja',
    })
  })

  it('un producto en unidades o sin tamaño cae a la unidad de ración o al paso', () => {
    expect(purchaseFormat(withProduct({ ...baseProduct, sizeFormat: 'ud', unitSize: 24 }))).toEqual({ kind: 'step', stepG: 100 })
    expect(purchaseFormat(withProduct({ ...baseProduct, unitSize: null }))).toEqual({ kind: 'step', stepG: 100 })
    const huevo = { ...FOODS.huevo, mercadonaProduct: { ...baseProduct, sizeFormat: 'ud' as const, unitSize: 12 } }
    expect(purchaseFormat(huevo)).toEqual({ kind: 'unit', grams: 60, name: 'ud' })
  })

  it('el peso escurrido manda en el envase', () => {
    const atunLata = withProduct({ ...baseProduct, packaging: 'Lata', unitSize: 0.24, drainedWeight: 0.18 })
    expect(purchaseFormat(atunLata)).toEqual({ kind: 'unit', grams: 180, name: 'Lata' })
  })

  it('manda la unidad de compra y después el paso propio', () => {
    expect(purchaseFormat(atun)).toEqual({ kind: 'unit', grams: 52, name: 'lata' })
    expect(purchaseFormat({ ...carne, purchaseStepG: 250 })).toEqual({ kind: 'step', stepG: 250 })
  })

  it('compara el nombre del envase con las unidades propias sin distinguir mayúsculas', () => {
    const product = { ...baseProduct, packaging: 'Bandeja', unitSize: 0.52 }
    const food = withProduct(product, { units: [{ id: 'u-b', name: 'bandeja', grams: 300 }] })
    expect(purchaseFormat(food)).toMatchObject({ name: 'Bandeja de 520 g' })
  })

  it('si el envase se llama como una unidad del alimento con otros gramos, se nombra con sus gramos', () => {
    const bandeja = { id: 'u-b', name: 'Bandeja', grams: 300 }
    const product = { ...baseProduct, packaging: 'Bandeja', unitSize: 0.52 }
    const food = withProduct(product, { units: [bandeja] })
    expect(purchaseFormat(food)).toEqual({ kind: 'unit', grams: 520, name: 'Bandeja de 520 g' })
    expect(purchaseAmountText(roundPurchase(1000, food))).toBe('2 bandejas de 520 g')
    // Con los mismos gramos no hay choque: conserva el nombre.
    const same = withProduct(product, { units: [{ id: 'u-b', name: 'Bandeja', grams: 520 }] })
    expect(purchaseFormat(same)).toEqual({ kind: 'unit', grams: 520, name: 'Bandeja' })
  })

  it('en carnicería, un producto vinculado con peso manda; sin producto, a peso (nunca la unidad de ración)', () => {
    const product = { ...baseProduct, packaging: 'Bandeja', unitSize: 0.52 }
    const bandeja = { id: 'u-b', name: 'Bandeja', grams: 300 }
    expect(purchaseFormat({ ...carne, mercadonaProduct: product })).toEqual({ kind: 'unit', grams: 520, name: 'Bandeja' })
    expect(purchaseFormat({ ...carne, units: [bandeja], portionUnitId: 'u-b' })).toEqual({ kind: 'step', stepG: 100 })
  })

  it('la unidad de compra gana a la de ración', () => {
    const food = makeFood('f', 'X', 1, 1, 1, 1, {
      units: [
        { id: 'a', name: 'ud', grams: 60 },
        { id: 'b', name: 'caja', grams: 500 },
      ],
      portionUnitId: 'a',
      purchaseUnitId: 'b',
    })
    expect(purchaseFormat(food)).toEqual({ kind: 'unit', grams: 500, name: 'caja' })
  })

  it('usa la unidad de ración salvo en carnicería, y si no el paso de la tienda', () => {
    const huevo = { ...FOODS.huevo, store: 'greengrocer' as const }
    expect(purchaseFormat(huevo)).toEqual({ kind: 'unit', grams: 60, name: 'ud' })
    expect(purchaseFormat({ ...huevo, store: 'butcher' })).toEqual({ kind: 'step', stepG: 100 })
    expect(purchaseFormat(FOODS.arroz)).toEqual({ kind: 'step', stepG: 100 })
    expect(purchaseFormat({ ...FOODS.arroz, store: 'greengrocer' })).toEqual({ kind: 'step', stepG: 100 })
  })
})

describe('roundPurchase', () => {
  it('300,0000001 g no salta a otro paso', () => {
    expect(roundPurchase(300.0000001, carne).grams).toBe(300)
  })

  it('los gramos de una unidad con decimales nunca quedan por debajo de lo pedido', () => {
    const unit = makeFood('f-u', 'U', 1, 1, 1, 1, { units: [{ id: 'u', name: 'ud', grams: 33.334 }], purchaseUnitId: 'u' })
    const bought = roundPurchase(100.002, unit)
    expect(bought.units).toBe(3)
    expect(bought.grams).toBe(100.01)
  })

  it('redondea hacia arriba al paso', () => {
    expect(roundPurchase(450, carne).grams).toBe(500)
    expect(roundPurchase(101, carne).grams).toBe(200)
  })

  it('redondea a unidades enteras', () => {
    expect(roundPurchase(120, atun)).toEqual({ grams: 156, units: 3, unitName: 'lata' })
  })

  it('el ruido de coma flotante no salta al siguiente múltiplo', () => {
    expect(roundPurchase(300.0000001, carne).grams).toBe(300)
    expect(roundPurchase(300.01, carne).grams).toBe(400)
  })

  it('0 g no se compra nada', () => {
    expect(roundPurchase(0, carne)).toEqual({ grams: 0, units: null, unitName: null })
    expect(roundPurchase(-5, atun)).toEqual({ grams: 0, units: 0, unitName: 'lata' })
  })
})

describe('purchaseAmountParts', () => {
  it('separa el número de su unidad para poder apilarlos', () => {
    expect(purchaseAmountParts({ grams: 156, units: 3, unitName: 'lata' })).toEqual({ value: '3', unit: 'latas' })
    expect(purchaseAmountParts({ grams: 520, units: 1, unitName: 'Bandeja de 520 g' })).toEqual({ value: '1', unit: 'bandeja de 520 g' })
    expect(purchaseAmountParts({ grams: 500, units: null, unitName: null })).toEqual({ value: '500', unit: 'g' })
    expect(purchaseAmountParts({ grams: 1200, units: null, unitName: null })).toEqual({ value: '1,2', unit: 'kg' })
  })
})

describe('purchaseAmountText', () => {
  it('habla de unidades, gramos y kilos', () => {
    expect(purchaseAmountText({ grams: 156, units: 3, unitName: 'lata' })).toBe('3 latas')
    expect(purchaseAmountText({ grams: 52, units: 1, unitName: 'lata' })).toBe('1 lata')
    expect(purchaseAmountText({ grams: 500, units: null, unitName: null })).toBe('500 g')
    expect(purchaseAmountText({ grams: 1200, units: null, unitName: null })).toBe('1,2 kg')
  })
})
