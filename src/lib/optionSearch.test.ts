import { describe, expect, it } from 'vitest'
import { labelOfValue, searchOptions, type SearchOption } from '@/lib/optionSearch'

const OPTIONS: SearchOption<string>[] = [
  { value: 'x', label: 'Crear «Kéfir»', pinned: true },
  { value: 'a', label: 'Agua' },
  { value: 'p1', label: 'Salmón a la plancha', group: 'Proteína' },
  { value: 'p2', label: 'Pechuga de pollo', group: 'Proteína' },
  { value: 'h1', label: 'Arroz integral', group: 'Hidrato' },
]

describe('searchOptions', () => {
  it('con consulta vacía devuelve fijas, sin grupo y grupos en orden', () => {
    const sections = searchOptions(OPTIONS, '  ')
    expect(sections.map((section) => section.title)).toEqual([null, null, 'Proteína', 'Hidrato'])
    expect(sections.flatMap((section) => section.options)).toHaveLength(5)
  })

  it('filtra sin acentos y por varias palabras', () => {
    const sections = searchOptions(OPTIONS, 'salmon plancha')
    expect(sections.flatMap((section) => section.options.map((option) => option.value))).toEqual(['x', 'p1'])
  })

  it('no filtra las opciones fijas', () => {
    expect(searchOptions(OPTIONS, 'zzz')).toEqual([{ title: null, options: [OPTIONS[0]] }])
  })

  it('quita los grupos vacíos', () => {
    const titles = searchOptions(OPTIONS, 'arroz').map((section) => section.title)
    expect(titles).toEqual([null, 'Hidrato'])
  })

  it('ordena los grupos por primera aparición', () => {
    const options: SearchOption<string>[] = [
      { value: '1', label: 'Uno', group: 'B' },
      { value: '2', label: 'Dos', group: 'A' },
      { value: '3', label: 'Tres', group: 'B' },
    ]
    expect(searchOptions(options, '').map((section) => section.title)).toEqual(['B', 'A'])
  })

  it('no muta la entrada', () => {
    const frozen = Object.freeze(OPTIONS.map((option) => Object.freeze({ ...option })))
    expect(() => searchOptions(frozen, 'pollo')).not.toThrow()
  })
})

describe('labelOfValue', () => {
  it('devuelve la etiqueta de la opción', () => {
    expect(labelOfValue(OPTIONS, 'p2')).toBe('Pechuga de pollo')
  })

  it('devuelve null si el valor no existe', () => {
    expect(labelOfValue(OPTIONS, 'nada')).toBeNull()
  })
})
