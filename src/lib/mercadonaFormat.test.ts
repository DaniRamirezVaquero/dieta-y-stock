import { describe, expect, it } from 'vitest'
import {
  productFormatText,
  productGrams,
  productSeemsUnrelated,
  purchaseUnitName,
  thumbnailUrl,
  toMercadonaProduct,
  type MercadonaProduct,
} from './mercadonaFormat'

const base: MercadonaProduct = {
  id: '1', name: 'X', packaging: null, thumbnailUrl: null, sizeFormat: null, unitSize: null, totalUnits: null,
  unitName: null, packSize: null, drainedWeight: null, approx: false, isPack: false, ean: null, categoryId: null,
}
const pollo: MercadonaProduct = { ...base, packaging: 'Bandeja', sizeFormat: 'kg', unitSize: 0.52, approx: true }
const atun: MercadonaProduct = {
  ...base, packaging: 'Pack-3', sizeFormat: 'kg', unitSize: 0.24, drainedWeight: 0.18, packSize: 0.06, totalUnits: 3,
  unitName: 'latas', isPack: true,
}
const yogur: MercadonaProduct = {
  ...base, sizeFormat: 'kg', unitSize: 0.75, packSize: 0.125, totalUnits: 6, unitName: 'ud.', isPack: true,
}
const leche: MercadonaProduct = { ...base, packaging: 'Brik', sizeFormat: 'l', unitSize: 1 }
const huevos: MercadonaProduct = { ...base, packaging: 'Paquete', sizeFormat: 'ud', unitSize: 24 }
const platano: MercadonaProduct = { ...base, packaging: 'Pieza', sizeFormat: 'kg', unitSize: 0.16, approx: true }

describe('productGrams', () => {
  it.each([
    ['bandeja', pollo, 520],
    ['atún Pack-3 (escurrido)', atun, 180],
    ['yogur pack 6', yogur, 750],
    ['leche 1 L', leche, 1000],
    ['fruta suelta', platano, 160],
    ['huevos (ud)', huevos, null],
    ['sin tamaño', base, null],
  ])('%s', (_name, product, expected) => {
    expect(productGrams(product)).toBe(expected)
  })
  it('sin unitSize ni escurrido devuelve null', () => {
    expect(productGrams({ ...base, sizeFormat: 'kg' })).toBeNull()
  })
})

describe('productFormatText', () => {
  it('bandeja aproximada', () => expect(productFormatText(pollo)).toBe('Bandeja · ≈520 g'))
  it('pack con escurrido', () => expect(productFormatText(atun)).toBe('Pack 3 × 60 g · 180 g escurrido'))
  it('pack sin escurrido', () => expect(productFormatText(yogur)).toBe('Pack 6 × 125 g · 750 g'))
  it('litros', () => expect(productFormatText(leche)).toBe('Brik · 1 L'))
  it('menos de un litro en ml', () => {
    expect(productFormatText({ ...leche, unitSize: 0.75 })).toBe('Brik · 750 ml')
  })
  it('unidades', () => expect(productFormatText(huevos)).toBe('Paquete · 24 ud'))
  it('sin datos de tamaño', () => expect(productFormatText({ ...base, packaging: 'Caja' })).toBe('Caja'))
  it('no es aproximado sin approx', () => {
    expect(productFormatText({ ...pollo, approx: false })).not.toContain('≈')
  })
})

describe('purchaseUnitName', () => {
  it('usa el envase con la primera en mayúscula', () => expect(purchaseUnitName(pollo)).toBe('Bandeja'))
  it('no toca el resto del nombre', () => expect(purchaseUnitName({ ...base, packaging: ' MINI pack ' })).toBe('Mini pack'))
  it('pack sin envase', () => expect(purchaseUnitName(yogur)).toBe('Pack'))
  it('envase por defecto', () => expect(purchaseUnitName(base)).toBe('Envase'))
  it('como mucho 30 caracteres', () => {
    expect(purchaseUnitName({ ...base, packaging: 'a'.repeat(50) })).toHaveLength(30)
  })
})

describe('thumbnailUrl', () => {
  const url = 'https://prod-mercadona.imgix.net/images/a.jpg?fit=crop&h=300&w=300'
  it('cambia w y h', () => {
    const out = thumbnailUrl(url) ?? ''
    expect(out).toContain('w=96')
    expect(out).toContain('h=96')
    expect(out).toContain('fit=crop')
  })
  it('acepta otro tamaño', () => expect(thumbnailUrl(url, 48)).toContain('w=48'))
  it.each([null, '', 'https://evil.example/x.jpg', 'https://prod-mercadona.imgix.net.evil.com/x.jpg'])(
    'ajena o vacía (%j) → null',
    (input) => expect(thumbnailUrl(input)).toBeNull(),
  )
})

describe('toMercadonaProduct', () => {
  it('convierte los numeric que llegan como texto', () => {
    const p = toMercadonaProduct({
      id: '2787', display_name: 'Filetes', packaging: 'Bandeja', thumbnail_url: null, size_format: 'kg',
      unit_size: '0.520', total_units: null, unit_name: null, pack_size: null, drained_weight: null,
      approx_size: true, is_pack: false, ean: null,
    })
    expect(p).toMatchObject({ id: '2787', name: 'Filetes', unitSize: 0.52, sizeFormat: 'kg', approx: true, categoryId: null })
  })
  it('lleva la subcategoría (pasillo) si viene', () => {
    const p = toMercadonaProduct({
      id: '2787', display_name: 'Filetes', packaging: null, thumbnail_url: null, size_format: 'kg', unit_size: 0.52,
      total_units: null, unit_name: null, pack_size: null, drained_weight: null, approx_size: false, is_pack: false,
      ean: null, category_id: 38,
    })
    expect(p.categoryId).toBe(38)
  })
  it('un size_format desconocido queda en null', () => {
    expect(
      toMercadonaProduct({
        id: '1', display_name: 'a', packaging: null, thumbnail_url: null, size_format: 'xx', unit_size: null,
        total_units: null, unit_name: null, pack_size: null, drained_weight: null, approx_size: false, is_pack: false, ean: null,
      }).sizeFormat,
    ).toBeNull()
  })
})

describe('productSeemsUnrelated', () => {
  const named = (name: string): MercadonaProduct => ({ ...base, name })

  it('un producto sin ninguna palabra en común con el alimento no parece suyo', () => {
    expect(productSeemsUnrelated('Canónigos', named('Plátano de Canarias'))).toBe(true)
  })

  it('con una palabra en común (aunque sea plural o con acentos) sí', () => {
    expect(productSeemsUnrelated('Pechuga de pollo', named('Filetes pechuga de pollo'))).toBe(false)
    expect(productSeemsUnrelated('Plátano', named('Platanos de Canarias'))).toBe(false)
  })

  it('un alimento sin palabras significativas no avisa', () => {
    expect(productSeemsUnrelated('de la', named('Plátano'))).toBe(false)
  })
})
