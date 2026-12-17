import { describe, expect, it } from 'vitest'
import { applyGenerics } from './dietGenerics'
import { buildImportDraft, type Catalog } from './dietImport'
import { findProblems } from './dietProblems'
import { dietFileSchema, type DietFile } from './dietSchema'
import { CATALOG, counter, food } from './dietTestKit'

const GENERICS: Catalog = {
  foods: [
    ...CATALOG.foods,
    food('g-fruta', 'Fruta', [['u-pieza', 'pieza', 150]]),
    food('g-secos', 'Frutos secos', [['u-punado', 'puñado', 25]]),
    food('g-semillas', 'Semillas', [['u-cucharada', 'cucharada', 10]]),
    food('f-kiwi', 'Kiwi', [['u-kiwi', 'ud', 75]]),
    food('f-nueces', 'Nueces', [['u-nuez', 'ud', 5]]),
  ],
  dishes: [],
}

type Raw = Record<string, unknown>

const food_ = (alimento: string, cantidad: number | null = null, unidad: string | null = null, extra: Raw = {}) => ({
  alimento,
  cantidad,
  unidad,
  ...extra,
})
const option = (nombre: string, ...elementos: Raw[]) => ({ nombre, texto: `1 ${nombre}`, elementos })
const fileWith = (opciones: Raw[], extra: Raw = {}): DietFile =>
  dietFileSchema.parse({ version: 1, semanas: 1, comidas: [{ comida: 'media_manana', opciones }], ...extra })

const run = (file: DietFile, catalog: Catalog = GENERICS) => {
  const result = applyGenerics(file, catalog)
  return { ...result, options: result.file.comidas[0].opciones }
}
const elementsOf = (file: DietFile) =>
  file.comidas[0].opciones.flatMap((item) => item.elementos.map(({ alimento, cantidad, unidad }) => [alimento, cantidad, unidad ?? null]))

const FRUITS = ['Kiwi', 'Manzana', 'Pera', 'Plátano', 'Naranja', 'Mandarinas', 'Melón', 'Sandía', 'Piña', 'Uvas']

describe('applyGenerics: opciones de un bloque', () => {
  it('junta las diez frutas de media mañana en una sola opción «Fruta»', () => {
    const result = run(fileWith(FRUITS.map((name) => option(name, food_(name, 1, 'ud')))))
    expect(result.options).toHaveLength(1)
    expect(result.options[0]).toMatchObject({ nombre: 'Fruta', texto: '1 Kiwi' })
    expect(elementsOf(result.file)).toEqual([['Fruta', 1, 'pieza']])
    expect(result.changes).toBe(9)
    expect(result.grouped).toEqual([{ generic: 'Fruta', from: FRUITS }])
    expect(dietFileSchema.safeParse(result.file).success).toBe(true)
  })

  it('conserva el acompañante sin kcal que tienen todas', () => {
    const drink = food_('Infusión')
    const result = run(fileWith([option('Kiwi', food_('Kiwi', 1, 'ud'), drink), option('Pera', food_('Pera', 1, 'ud'), drink)]))
    expect(result.options).toHaveLength(1)
    expect(result.options[0].nombre).toBe('Fruta + Infusión')
    expect(elementsOf(result.file)).toEqual([
      ['Fruta', 1, 'pieza'],
      ['Infusión', null, null],
    ])
  })

  it('acepta un acompañante con cantidad si no tiene kcal', () => {
    const water = { ...food('f-cafe', 'Café'), kcal: 0 }
    const coffee = food_('Café', 200)
    const result = run(
      fileWith([option('Kiwi', food_('Kiwi', 1, 'ud'), coffee), option('Pera', food_('Pera', 1, 'ud'), coffee)]),
      { ...GENERICS, foods: [...GENERICS.foods, water] },
    )
    expect(result.options).toHaveLength(1)
  })

  it.each([
    ['una opción lleva algo más con kcal', [option('Piña con yogur', food_('Piña', 150), food_('Yogur natural', 125)), option('Kiwi', food_('Kiwi', 1, 'ud'))]],
    ['los acompañantes no coinciden', [option('Kiwi', food_('Kiwi', 1, 'ud'), food_('Infusión')), option('Pera', food_('Pera', 1, 'ud'))]],
    ['son de grupos distintos', [option('Kiwi', food_('Kiwi', 1, 'ud')), option('Nueces', food_('Nueces', 30))]],
    ['solo se nombra un alimento', [option('Un plátano', food_('Plátano', 1, 'ud')), option('Dos plátanos', food_('Plátano', 2, 'ud'))]],
    ['es la única opción', [option('Manzana', food_('Manzana', 1, 'ud'))]],
    ['no son de ningún grupo', [option('Yogur', food_('Yogur natural', 125)), option('Queso', food_('Queso fresco', 80))]],
  ])('no junta nada si %s', (_name, options) => {
    const file = fileWith(options)
    const result = run(file)
    expect(result.file.comidas).toEqual(file.comidas)
    expect(result.changes).toBe(0)
  })

  it('en gramos conserva los gramos', () => {
    const result = run(fileWith([option('Nueces', food_('Nueces', 30)), option('Almendras', food_('Almendras', 30))]))
    expect(elementsOf(result.file)).toEqual([['Frutos secos', 30, null]])
  })

  it('un número pequeño sin unidad de fruta son piezas', () => {
    const result = run(fileWith([option('Kiwi', food_('Kiwi', 2)), option('Pera', food_('Pera', 1, 'ud'))]))
    expect(elementsOf(result.file)).toEqual([['Fruta', 2, 'pieza']])
  })

  it('las unidades contadas de frutos secos pasan a gramos si se sabe lo que pesan', () => {
    const result = run(fileWith([option('Nueces', food_('Nueces', 6, 'ud')), option('Almendras', food_('Almendras', 25))]))
    expect(elementsOf(result.file)).toEqual([['Frutos secos', 30, null]])
  })

  it('sin saber lo que pesa la unidad, usa la del genérico con la misma cantidad', () => {
    const result = run(fileWith([option('Avellanas', food_('Avellanas', 1, 'bolsita')), option('Nueces', food_('Nueces', 30))]))
    expect(elementsOf(result.file)).toEqual([['Frutos secos', 1, 'puñado']])
  })

  it('una medida declarada en la dieta se convierte en gramos', () => {
    const result = run(
      fileWith([option('Fresas', food_('Fresas', 2, 'taza')), option('Pera', food_('Pera', 1, 'ud'))], {
        unidades_nuevas: [{ alimento: 'Fresas', nombre: 'taza', gramos: 150 }],
      }),
    )
    expect(elementsOf(result.file)).toEqual([['Fruta', 300, null]])
  })

  it.each([
    ['con «ud»', 'ud'],
    ['sin unidad', null],
  ])('las frutas pequeñas contadas %s pasan a gramos, no a piezas', (_name, unit) => {
    const cherries = food('f-cerezas', 'Cerezas', [['u-cereza', 'ud', 8]])
    const result = run(fileWith([option('Cerezas', food_('Cerezas', 10, unit)), option('Manzana', food_('Manzana', 1, 'ud'))]), {
      ...GENERICS,
      foods: [...GENERICS.foods, cherries],
    })
    expect(elementsOf(result.file)).toEqual([['Fruta', 80, null]])
  })

  it('sin el genérico en el catálogo no cambia nada', () => {
    const file = fileWith([
      option('Kiwi', food_('Kiwi', 1, 'ud')),
      option('Pera', food_('Pera', 1, 'ud')),
      option('Fruta', food_('Fruta de temporada', 1, 'ud')),
    ])
    const result = run(file, CATALOG)
    expect(result.file).toEqual(file)
    expect(result.changes).toBe(0)
  })
})

describe('applyGenerics: alternativas y nombres de grupo', () => {
  it('«nueces o almendras» queda en «Frutos secos» sin alternativas', () => {
    const element = food_('Nueces', 30, null, { alternativas: [food_('Almendras', 30)] })
    const result = run(fileWith([option('Nueces o almendras', element)]))
    expect(result.options[0].elementos).toEqual([{ alimento: 'Frutos secos', cantidad: 30, unidad: null, alternativas: [] }])
    expect(result.changes).toBe(1)
    expect(result.grouped).toEqual([{ generic: 'Frutos secos', from: ['Nueces', 'Almendras'] }])
  })

  it('«plátano u otra fruta» queda en «Fruta»', () => {
    const element = food_('Plátano', 1, 'ud', { alternativas: [food_('otra fruta', 1, 'ud')] })
    const result = run(fileWith([option('Plátano', element)]))
    expect(elementsOf(result.file)).toEqual([['Fruta', 1, 'pieza']])
  })

  it.each([
    ['dos yogures', food_('Yogur natural', 125, null, { alternativas: [food_('Yogur griego', 125)] })],
    ['grupos distintos', food_('Manzana', 1, 'ud', { alternativas: [food_('Yogur natural', 125)] })],
  ])('no toca un «o» con %s', (_name, element) => {
    const file = fileWith([option('Elige', element)])
    expect(run(file).file.comidas).toEqual(file.comidas)
  })

  it('un nombre de grupo en un elemento o en una alternativa pasa al genérico', () => {
    const element = food_('Yogur natural', 125, null, { alternativas: [food_('fruta de temporada', 1, 'ud')] })
    const result = run(fileWith([option('Elige', element, food_('semillas', 10))]))
    expect(result.options[0].elementos[0].alternativas).toEqual([food_('Fruta', 1, 'pieza')])
    expect(result.options[0].elementos[1]).toMatchObject({ alimento: 'Semillas', cantidad: 10, unidad: null })
  })

  it('«fruta de temporada» en un ingrediente de receta pasa a «Fruta»', () => {
    const file = fileWith([option('Bol', { plato: 'Bol de fruta' })], {
      platos_nuevos: [
        {
          nombre: 'Bol de fruta',
          ingredientes: [
            { alimento: 'fruta de temporada', papel: 'periferico', cantidad: 150, base: 'racion' },
            { alimento: 'Manzana', papel: 'periferico', cantidad: 1, unidad: 'ud', base: 'racion' },
          ],
        },
      ],
    })
    const ingredients = run(file).file.platos_nuevos[0].ingredientes
    expect(ingredients.map((item) => [item.alimento, item.cantidad, item.unidad ?? null, item.papel])).toEqual([
      ['Fruta', 150, null, 'periferico'],
      ['Manzana', 1, 'ud', 'periferico'],
    ])
  })

  it('no cuenta como cambio un genérico que ya venía bien escrito', () => {
    const file = fileWith([option('Bol', { plato: 'Bol' })], {
      platos_nuevos: [{ nombre: 'Bol', ingredientes: [{ alimento: 'Fruta', papel: 'basico' }] }],
    })
    expect(run(file).changes).toBe(0)
  })

  it('declara la unidad del genérico si el catálogo no la tiene, y la revisión no pide nada', () => {
    const catalog: Catalog = { foods: [food('g-fruta', 'Fruta')], dishes: [] }
    const result = run(fileWith([option('Fruta', food_('fruta', 1, 'ud'))]), catalog)
    expect(result.file.unidades_nuevas).toEqual([{ alimento: 'Fruta', nombre: 'pieza', gramos: 150 }])
    const draft = buildImportDraft(result.file, catalog, { today: '2026-11-02', hasPreviousDiet: false, newId: counter() })
    expect(findProblems(draft, catalog)).toEqual([])
  })
})
