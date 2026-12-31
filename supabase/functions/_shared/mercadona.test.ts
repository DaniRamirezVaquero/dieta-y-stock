import { describe, expect, it } from 'vitest'
import { normalizeSearch } from '@/lib/text'
import {
  apiUrl,
  mercadonaSubcategories,
  isValidProductId,
  normalizeName,
  pickStaleCategories,
  productsOfCategory,
  toProductRow,
  treeIsStale,
} from './mercadona'
import { FAKE_TREE, fakeCategory } from './mercadonaFake'

const NOW = '2026-11-15T10:00:00.000Z'
const IMG = 'https://prod-mercadona.imgix.net/images/x.jpg?fit=crop&h=300&w=300'

const pollo = {
  id: '2787',
  display_name: 'Filetes pechuga de pollo',
  packaging: 'Bandeja',
  thumbnail: IMG,
  published: true,
  price_instructions: {
    unit_price: 5.5,
    bulk_price: 10.5,
    reference_price: 10.5,
    unit_size: 0.52,
    size_format: 'kg',
    approx_size: true,
    is_pack: false,
  },
}

describe('normalizeName', () => {
  it('coincide con normalizeSearch del cliente', () => {
    expect(normalizeName('Plátano de Canarias')).toBe(normalizeSearch('Plátano de Canarias'))
  })
  it('colapsa espacios', () => {
    expect(normalizeName('  Leche   ENTERA ')).toBe('leche entera')
  })
})

describe('mercadonaSubcategories', () => {
  const tree = {
    results: [
      { id: 12, name: 'Carne', categories: [{ id: 38, name: 'Aves y pollo' }, { id: 'x', name: 'mal' }] },
      { id: 26, name: 'Limpieza y hogar', categories: [{ id: 500, name: 'Detergentes' }] },
      { id: 24, name: 'Bebé', categories: [{ id: 501, name: 'Pañales' }] },
      null,
    ],
  }
  it('incluye las raíces de casa y descarta las entradas malformadas', () => {
    expect(mercadonaSubcategories(tree)).toEqual([
      { id: 38, name: 'Aves y pollo', rootId: 12, rootName: 'Carne', position: 0 },
      { id: 500, name: 'Detergentes', rootId: 26, rootName: 'Limpieza y hogar', position: 1 },
      { id: 501, name: 'Pañales', rootId: 24, rootName: 'Bebé', position: 2 },
    ])
  })
  it('numera las subcategorías en el orden del árbol, raíz a raíz', () => {
    const ordered = {
      results: [
        { id: 27, name: 'Fruta y verdura', categories: [{ id: 29, name: 'Fruta' }, { id: 30, name: 'Verdura' }] },
        { id: 12, categories: [{ id: 38, name: 'Aves y pollo' }] },
      ],
    }
    expect(mercadonaSubcategories(ordered).map(({ id, rootName, position }) => ({ id, rootName, position }))).toEqual([
      { id: 29, rootName: 'Fruta y verdura', position: 0 },
      { id: 30, rootName: 'Fruta y verdura', position: 1 },
      { id: 38, rootName: null, position: 2 },
    ])
  })
  it.each([null, undefined, 3, {}, { results: 'x' }])('con %j devuelve []', (input) => {
    expect(mercadonaSubcategories(input)).toEqual([])
  })
})

describe('MERCADONA_FAKE', () => {
  it('el árbol falso trae raíces de casa y sus productos salen por subcategoría', () => {
    const subs = mercadonaSubcategories(FAKE_TREE)
    expect(subs.map((s) => s.rootId)).toEqual([12, 9, 21, 26])
    const names = (id: number) => productsOfCategory(fakeCategory(id)).map((p) => p.display_name)
    expect(names(46)).toEqual(['Papel higiénico doble rollo'])
    expect(names(47)).toEqual(['Detergente líquido'])
    expect(names(38)).not.toContain('Papel higiénico doble rollo')
  })
})

describe('productsOfCategory', () => {
  it('aplana las subcategorías', () => {
    const json = { categories: [{ products: [{ id: '1' }, 3] }, { products: [{ id: '2' }] }, 'x'] }
    expect(productsOfCategory(json)).toEqual([{ id: '1' }, { id: '2' }])
  })
  it('con forma ajena devuelve []', () => {
    expect(productsOfCategory({ categories: 3 })).toEqual([])
    expect(productsOfCategory(null)).toEqual([])
  })
})

describe('toProductRow', () => {
  it('copia el formato y nunca los precios', () => {
    const row = toProductRow(pollo, 38, NOW)
    expect(row).toMatchObject({
      id: '2787',
      packaging: 'Bandeja',
      size_format: 'kg',
      unit_size: 0.52,
      approx_size: true,
      search_name: 'filetes pechuga de pollo bandeja',
      published: true,
      seen_at: NOW,
    })
    expect(JSON.stringify(row)).not.toMatch(/price/)
    expect(Object.keys(row ?? {}).some((key) => key.includes('price'))).toBe(false)
  })
  it('descarta una miniatura de otro dominio', () => {
    expect(toProductRow({ ...pollo, thumbnail: 'https://evil.example/x.jpg' }, 1, NOW)?.thumbnail_url).toBeNull()
  })
  it('conserva la miniatura de imgix', () => {
    expect(toProductRow(pollo, 1, NOW)?.thumbnail_url).toBe(IMG)
  })
  it('sin id o sin display_name devuelve null', () => {
    expect(toProductRow({ ...pollo, display_name: '' }, 1, NOW)).toBeNull()
    expect(toProductRow({ ...pollo, id: 'abc' }, 1, NOW)).toBeNull()
    expect(toProductRow('x', 1, NOW)).toBeNull()
  })
  it('acepta un id numérico y un size_format en mayúsculas o desconocido', () => {
    expect(toProductRow({ ...pollo, id: 2787, price_instructions: { size_format: 'KG' } }, 1, NOW)?.size_format).toBe('kg')
    expect(toProductRow({ ...pollo, price_instructions: { size_format: 'pack' } }, 1, NOW)?.size_format).toBeNull()
  })
  it('recorta nombres largos y tolera price_instructions ausente', () => {
    const row = toProductRow({ id: '9', display_name: 'a'.repeat(300), packaging: null }, 1, NOW)
    expect(row?.display_name).toHaveLength(200)
    expect(row?.unit_size).toBeNull()
    expect(row?.packaging).toBeNull()
  })
  it('lee un pack con escurrido', () => {
    const row = toProductRow(
      { id: '18092', display_name: 'Atún', packaging: 'Pack-3', price_instructions: {
        is_pack: true, total_units: 3, unit_name: 'latas', pack_size: 0.06, unit_size: 0.24, drained_weight: 0.18, size_format: 'kg',
      } },
      1,
      NOW,
    )
    expect(row).toMatchObject({ is_pack: true, total_units: 3, unit_name: 'latas', pack_size: 0.06, drained_weight: 0.18 })
  })
  it('un tamaño que redondea a 0 (azafrán, 0,0004 kg) queda en null y el resto a 3 decimales', () => {
    const row = toProductRow({ ...pollo, price_instructions: { size_format: 'kg', unit_size: 0.0004, pack_size: 0.12345 } }, 1, NOW)
    expect(row?.unit_size).toBeNull()
    expect(row?.pack_size).toBe(0.123)
  })
  it('descarta a null los tamaños fuera de rango en vez de hacer fallar la categoría (C4)', () => {
    const row = toProductRow(
      { ...pollo, price_instructions: { size_format: 'kg', unit_size: 1_000_000, pack_size: 5e9, drained_weight: 1_000_000.4, total_units: 3_000_000_000 } },
      1,
      NOW,
    )
    expect(row?.unit_size).toBeNull()
    expect(row?.pack_size).toBeNull()
    expect(row?.drained_weight).toBeNull()
    expect(row?.total_units).toBeNull()
  })
  it('conserva los valores en el límite que sí caben (C4)', () => {
    const row = toProductRow(
      { ...pollo, price_instructions: { size_format: 'kg', unit_size: 999_999.999, total_units: 100_000 } },
      1,
      NOW,
    )
    expect(row?.unit_size).toBe(999_999.999)
    expect(row?.total_units).toBe(100_000)
    expect(toProductRow({ ...pollo, price_instructions: { total_units: 100_001 } }, 1, NOW)?.total_units).toBeNull()
  })
  it('published false se respeta', () => {
    expect(toProductRow({ ...pollo, published: false }, 1, NOW)?.published).toBe(false)
  })
})

describe('apiUrl', () => {
  it('añade el almacén válido', () => {
    expect(apiUrl('categories/38/', 'vlc1')).toBe('https://tienda.mercadona.es/api/categories/38/?lang=es&wh=vlc1')
  })
  it.each(['x;drop', '', 'VLC1', null, undefined])('sin wh con %j', (wh) => {
    expect(apiUrl('categories/', wh)).toBe('https://tienda.mercadona.es/api/categories/?lang=es')
  })
})

describe('isValidProductId', () => {
  it.each([['2787', true], ['', false], ['12a', false], ['12345678901', false], [5, false]])('%j → %s', (id, ok) => {
    expect(isValidProductId(id)).toBe(ok)
  })
})

describe('pickStaleCategories', () => {
  const now = new Date('2026-11-15T10:00:00Z')
  const rows = [
    { id: 1, synced_at: '2026-11-14T00:00:00Z' },
    { id: 2, synced_at: '2026-11-01T00:00:00Z' },
    { id: 3, synced_at: null },
    { id: 4, synced_at: '2026-10-01T00:00:00Z' },
    { id: 5, synced_at: null },
  ]
  it('primero las nunca copiadas y luego las más antiguas', () => {
    expect(pickStaleCategories(rows, now, 10)).toEqual([3, 5, 4, 2])
  })
  it('entre las nunca copiadas, las de casa van primero (repoblación)', () => {
    const mixed = [
      { id: 1, synced_at: null, root_id: 12 },
      { id: 2, synced_at: null, root_id: 26 },
      { id: 3, synced_at: null, root_id: 21 },
      { id: 4, synced_at: null },
    ]
    expect(pickStaleCategories(mixed, now, 10)).toEqual([2, 3, 1, 4])
    expect(pickStaleCategories(mixed, now, 2)).toEqual([2, 3])
  })
  it('respeta el límite y deja las recientes', () => {
    expect(pickStaleCategories(rows, now, 3)).toEqual([3, 5, 4])
    expect(pickStaleCategories([rows[0]], now, 5)).toEqual([])
  })
})

describe('treeIsStale', () => {
  const now = new Date('2026-11-15T10:00:00Z')
  it('sin categorías o con árbol viejo hay que pedirlo', () => {
    expect(treeIsStale(null, now)).toBe(true)
    expect(treeIsStale('2026-11-01T00:00:00Z', now)).toBe(true)
    expect(treeIsStale('2026-11-14T00:00:00Z', now)).toBe(false)
  })
  it('sin raíces de casa hay que pedirlo aunque el árbol sea reciente (repoblación)', () => {
    expect(treeIsStale('2026-11-14T00:00:00Z', now, false)).toBe(true)
    expect(treeIsStale('2026-11-14T00:00:00Z', now, true)).toBe(false)
  })
})
