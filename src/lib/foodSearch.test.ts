import { beforeEach, describe, expect, it, vi } from 'vitest'

const { invoke, searchOffFoods } = vi.hoisted(() => ({ invoke: vi.fn(), searchOffFoods: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { functions: { invoke } } }))
vi.mock('@/lib/openFoodFacts', () => ({ searchOffFoods }))

import { isClearMatch, lookupByProductName, lookupFoodMacros, rankCandidates, type FoodCandidate } from './foodSearch'

const macros = { kcal: 52, protein: 0.3, carbs: 13.8, fat: 0.2 }
const off = (name: string): FoodCandidate => ({ source: 'off', name, macros })
const usda = (name: string): FoodCandidate => ({ source: 'usda', name, macros })

beforeEach(() => {
  invoke.mockReset()
  searchOffFoods.mockReset()
})

describe('rankCandidates', () => {
  it('pone antes los que cubren todas las palabras buscadas y, entre ellos, los de nombre más corto', () => {
    const ranked = rankCandidates('manzana', [off('Zumo de naranja'), off('Manzana golden extra'), off('Manzana')])
    expect(ranked.map((c) => c.name)).toEqual(['Manzana', 'Manzana golden extra'])
  })
  it('a igual parecido, USDA (genérico y crudo) antes que OFF', () => {
    expect(rankCandidates('manzana', [off('Manzana'), usda('manzana')]).map((c) => c.source)).toEqual(['usda', 'off'])
  })
  it('ignora plurales, acentos y artículos', () => {
    expect(rankCandidates('plátanos', [off('El Platano')])).toHaveLength(1)
  })
})

describe('isClearMatch', () => {
  it('claro: cubre todas las palabras y trae como mucho una de más', () => {
    expect(isClearMatch('manzana', off('Manzana'))).toBe(true)
    expect(isClearMatch('manzana', off('Manzana golden'))).toBe(true)
  })
  it('no claro: palabras de más o sin cubrir', () => {
    expect(isClearMatch('manzana', off('Compota de manzana y plátano'))).toBe(false)
    expect(isClearMatch('pechuga de pollo', off('Pollo'))).toBe(false)
  })
})

describe('lookupFoodMacros', () => {
  it('USDA primero: si trae algo no consulta OFF', async () => {
    invoke.mockResolvedValue({ data: { candidates: [{ description: 'Apples, raw', macros }] }, error: null })
    const result = await lookupFoodMacros('Manzana ')
    expect(invoke).toHaveBeenCalledWith('food-search', { body: { name: 'Manzana' } })
    expect(result.data).toEqual([{ source: 'usda', name: 'Manzana', macros }])
    expect(searchOffFoods).not.toHaveBeenCalled()
  })
  it('sin resultados de USDA cae a OFF', async () => {
    invoke.mockResolvedValue({ data: { candidates: [] }, error: null })
    searchOffFoods.mockResolvedValue({ data: [{ name: 'Arroz redondo La Cigala', macros }], error: null })
    const result = await lookupFoodMacros('arroz redondo')
    expect(result.data).toEqual([off('Arroz redondo La Cigala')])
  })
  it('si USDA falla (sin configurar, red) sigue con OFF', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('boom') })
    searchOffFoods.mockResolvedValue({ data: [{ name: 'Manzana', macros }], error: null })
    expect((await lookupFoodMacros('manzana')).data).toEqual([off('Manzana')])
  })
  it('si todo falla da un error en español; si solo no hay nada, una lista vacía', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('boom') })
    searchOffFoods.mockResolvedValue({ data: null, error: { message: 'No hemos podido consultar Open Food Facts. Vuelve a intentarlo.' } })
    expect((await lookupFoodMacros('manzana')).error?.message).toContain('No hemos podido')
    invoke.mockResolvedValue({ data: { candidates: [] }, error: null })
    searchOffFoods.mockResolvedValue({ data: [], error: null })
    expect((await lookupFoodMacros('manzana')).data).toEqual([])
  })
  it('si invoke lanza una excepción (red, cliente sin sesión) sigue con OFF', async () => {
    invoke.mockRejectedValue(new TypeError('Failed to fetch'))
    searchOffFoods.mockResolvedValue({ data: [{ name: 'Manzana', macros }], error: null })
    expect((await lookupFoodMacros('manzana')).data).toEqual([off('Manzana')])
  })
  it('descarta las respuestas de USDA con forma ajena', async () => {
    invoke.mockResolvedValue({ data: { candidates: [{ description: 'x', macros: { kcal: 'mucho' } }, 'raro'] }, error: null })
    searchOffFoods.mockResolvedValue({ data: [], error: null })
    expect((await lookupFoodMacros('manzana')).data).toEqual([])
  })
  it('no devuelve candidatos de Open Food Facts cuyas calorías no cuadran con sus macros', async () => {
    const coherent = { kcal: 113, protein: 23.8, carbs: 0, fat: 2 }
    invoke.mockResolvedValue({ data: { candidates: [] }, error: null })
    searchOffFoods.mockResolvedValue({
      data: [{ name: 'Pechuga', macros: { ...coherent, kcal: 473 } }, { name: 'Pechuga fresca', macros: coherent }],
      error: null,
    })
    expect((await lookupFoodMacros('pechuga')).data).toEqual([{ source: 'off', name: 'Pechuga fresca', macros: coherent }])
  })
  it('un nombre de menos de 3 caracteres no llama a nadie', async () => {
    expect((await lookupFoodMacros(' a ')).data).toEqual([])
    expect(invoke).not.toHaveBeenCalled()
    expect(searchOffFoods).not.toHaveBeenCalled()
  })
})

describe('lookupByProductName', () => {
  const answer = (candidates: unknown[]) => ({ data: { candidates }, error: null })

  it('prueba el nombre del producto y lo va acortando (sin marca) hasta dar con algo claro', async () => {
    invoke.mockImplementation(async (_fn: string, { body }: { body: { name: string } }) =>
      body.name === 'Arroz' ? answer([{ description: 'Rice, white, raw', macros }]) : answer([]),
    )
    searchOffFoods.mockResolvedValue({ data: [], error: null })
    const result = await lookupByProductName('Arroz redondo Sabor')
    expect(result).toEqual({ candidate: usda('Arroz'), query: 'Arroz' })
    expect(invoke.mock.calls.map(([, options]) => (options as { body: { name: string } }).body.name)).toEqual([
      'Arroz redondo Sabor',
      'Arroz redondo',
      'Arroz',
    ])
  })
  it('se detiene en el primer resultado claro', async () => {
    invoke.mockResolvedValue(answer([{ description: 'Apples, raw', macros }]))
    const result = await lookupByProductName('Manzana golden Hacendado')
    expect(result?.query).toBe('Manzana golden Hacendado')
    expect(invoke).toHaveBeenCalledTimes(1)
  })
  it('no prueba más de 3 variantes ni baja de una palabra', async () => {
    invoke.mockResolvedValue(answer([]))
    searchOffFoods.mockResolvedValue({ data: [], error: null })
    expect(await lookupByProductName('Filetes de pechuga de pollo extra tierno')).toBeNull()
    expect(invoke).toHaveBeenCalledTimes(3)
    invoke.mockClear()
    expect(await lookupByProductName('Pan')).toBeNull()
    expect(invoke).toHaveBeenCalledTimes(1)
  })
  it('si el nombre lleva un calificativo de preparación, no lo acorta (arroz cocido ≠ arroz crudo)', async () => {
    invoke.mockResolvedValue(answer([]))
    searchOffFoods.mockResolvedValue({ data: [], error: null })
    expect(await lookupByProductName('Arroz cocido redondo Sabroz')).toBeNull()
    expect(invoke).toHaveBeenCalledTimes(1)
    invoke.mockClear()
    expect(await lookupByProductName('Tomate frito Hacendado')).toBeNull()
    expect(invoke).toHaveBeenCalledTimes(1)
  })
  const queries = () => searchOffFoods.mock.calls.map(([query]) => query as string)

  it('no corta lo que sigue a «de», «sin»…: sin «pollo» ya es otro alimento', async () => {
    invoke.mockResolvedValue(answer([]))
    searchOffFoods.mockResolvedValue({ data: [{ name: 'Filetes de pechuga de pavo', macros }], error: null })
    expect(await lookupByProductName('Filetes pechuga de pollo')).toBeNull()
    expect(queries()).toEqual(['Filetes pechuga de pollo'])
    searchOffFoods.mockClear()
    await lookupByProductName('Leche semidesnatada sin lactosa Hacendado')
    expect(queries()).toEqual(['Leche semidesnatada sin lactosa Hacendado', 'Leche semidesnatada sin lactosa'])
  })
  it('con el nombre acortado, no vale un candidato que añade una palabra ajena al producto', async () => {
    invoke.mockResolvedValue(answer([]))
    searchOffFoods.mockImplementation(async (query: string) => ({
      data: query === 'Pechuga' ? [{ name: 'Pechuga pavo', macros }] : [],
      error: null,
    }))
    expect(await lookupByProductName('Pechuga pollo')).toBeNull()
  })
  it('con el nombre completo sí admite una palabra de más', async () => {
    invoke.mockResolvedValue(answer([]))
    searchOffFoods.mockResolvedValue({ data: [{ name: 'Manzana golden', macros }], error: null })
    expect((await lookupByProductName('Manzana'))?.candidate.name).toBe('Manzana golden')
  })

  // 23,8 g de proteína y 2 g de grasa son unas 113 kcal, no 473.
  const mismatched = { kcal: 473, protein: 23.8, carbs: 0, fat: 2 }
  const coherent = { kcal: 113, protein: 23.8, carbs: 0, fat: 2 }

  it('salta el candidato de Open Food Facts cuyas calorías no cuadran y coge el siguiente', async () => {
    invoke.mockResolvedValue(answer([]))
    searchOffFoods.mockResolvedValue({ data: [{ name: 'Pechuga', macros: mismatched }, { name: 'Pechuga fresca', macros: coherent }], error: null })
    expect((await lookupByProductName('Pechuga'))?.candidate).toEqual({ source: 'off', name: 'Pechuga fresca', macros: coherent })
  })
  it('sin ningún candidato que cuadre prueba un nombre más corto y, si tampoco, no propone nada', async () => {
    invoke.mockResolvedValue(answer([]))
    searchOffFoods.mockResolvedValue({ data: [{ name: 'Pechuga pollo', macros: mismatched }], error: null })
    expect(await lookupByProductName('Pechuga pollo')).toBeNull()
    expect(searchOffFoods).toHaveBeenCalledTimes(2)
  })
  // El limón crudo tiene mucha fibra: 29 kcal frente a las 44 de la cuenta. Es un dato de laboratorio.
  it('no aplica la comprobación a los alimentos crudos de USDA', async () => {
    const lemon = { kcal: 29, protein: 1.1, carbs: 9.3, fat: 0.3 }
    invoke.mockResolvedValue(answer([{ description: 'Lemons, raw', macros: lemon }]))
    expect((await lookupByProductName('Limón'))?.candidate.macros).toEqual(lemon)
  })
  it('un resultado dudoso (no claro) no se usa', async () => {
    invoke.mockResolvedValue(answer([]))
    searchOffFoods.mockResolvedValue({ data: [{ name: 'Compota de manzana y plátano con cereales', macros }], error: null })
    expect(await lookupByProductName('Manzana')).toBeNull()
  })
})
