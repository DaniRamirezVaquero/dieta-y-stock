import { describe, expect, it } from 'vitest'
import type { MercadonaAisle } from './mercadona'
import { filterAisles, groupByAisle, OTHER_AISLE_NAME } from './shoppingAisles'

const linked = (categoryId: number | null) => ({ mercadonaProduct: { categoryId } as never })
const foods = new Map([
  ['pollo', linked(38)],
  ['pavo', linked(39)],
  ['platano', linked(44)],
  ['atun', linked(40)],
  ['raro', linked(999)],
  ['sin-cat', linked(null)],
  ['suelto', { mercadonaProduct: null }],
])
const aisle = (rootId: number, rootName: string | null, position: number | null, name = 'Sub'): MercadonaAisle => ({
  name,
  rootId,
  rootName,
  position,
})
const aisles = new Map<number, MercadonaAisle>([
  [38, aisle(12, 'Carne', 5, 'Aves y pollo')],
  [39, aisle(12, 'Carne', 3, 'Pavo')],
  [44, aisle(27, 'Fruta y verdura', 1)],
  [40, aisle(9, null, null, 'Atún en conserva')],
])
const rows = (...ids: string[]) => ids.map((foodId) => ({ foodId }))

describe('groupByAisle', () => {
  it('ordena las secciones por la posición más baja de sus pasillos y conserva el orden de las filas', () => {
    const groups = groupByAisle(rows('pollo', 'platano', 'pavo'), foods, aisles)
    expect(groups.map((group) => [group.id, group.name, group.rows.map((row) => row.foodId)])).toEqual([
      [27, 'Fruta y verdura', ['platano']],
      [12, 'Carne', ['pollo', 'pavo']],
    ])
  })

  it('una sección sin posición va al final, con el nombre de la subcategoría si no hay el de la raíz', () => {
    const groups = groupByAisle(rows('atun', 'pollo'), foods, aisles)
    expect(groups.map((group) => group.name)).toEqual(['Carne', 'Atún en conserva'])
  })

  it('lo no vinculado o de un pasillo desconocido va en «Otros», el último', () => {
    const groups = groupByAisle(rows('suelto', 'raro', 'pollo', 'sin-cat', 'fantasma'), foods, aisles)
    expect(groups.map((group) => group.name)).toEqual(['Carne', OTHER_AISLE_NAME])
    expect(groups[1]).toEqual({ id: null, name: 'Otros', rows: rows('suelto', 'raro', 'sin-cat', 'fantasma') })
  })

  it('un producto de casa vinculado agrupa en su sección, en el orden del árbol', () => {
    const withHouse = new Map([...foods, ['papel', linked(46)]])
    const allAisles = new Map([...aisles, [46, aisle(21, 'Cuidado del hogar', 7, 'Papel higiénico y celulosa')]])
    const groups = groupByAisle(rows('papel', 'pollo'), withHouse, allAisles)
    expect(groups.map((group) => [group.id, group.name, group.rows.map((row) => row.foodId)])).toEqual([
      [12, 'Carne', ['pollo']],
      [21, 'Cuidado del hogar', ['papel']],
    ])
  })

  it('a igual posición, por nombre', () => {
    const tied = new Map([
      [38, aisle(12, 'Carne', 1)],
      [44, aisle(27, 'Aceite', 1)],
    ])
    expect(groupByAisle(rows('pollo', 'platano'), foods, tied).map((group) => group.name)).toEqual(['Aceite', 'Carne'])
  })

  it('sin pasillos conocidos, todo en «Otros»', () => {
    expect(groupByAisle(rows('pollo'), foods, new Map())).toEqual([{ id: null, name: 'Otros', rows: rows('pollo') }])
    expect(groupByAisle([], foods, aisles)).toEqual([])
  })
})

describe('filterAisles', () => {
  it('deja solo las filas que se piden y quita las secciones vacías', () => {
    const groups = groupByAisle(rows('pollo', 'platano', 'pavo'), foods, aisles)
    const left = filterAisles(groups, (row) => row.foodId !== 'platano')
    expect(left.map((group) => [group.name, group.rows.length])).toEqual([['Carne', 2]])
  })
})
