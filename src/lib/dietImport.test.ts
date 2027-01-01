import { describe, expect, it } from 'vitest'
import { allFoods, buildImportDraft, findUnit, unitsOfFood } from './dietImport'
import { CATALOG, counter } from './dietTestKit'
import { dietFileSchema, type DietFile } from './dietSchema'

type Json = Record<string, unknown>

function file(extra: Json = {}, elementos: Json[] = [{ plato: 'Lentejas con verduras' }]): DietFile {
  return dietFileSchema.parse({
    version: 1,
    semanas: 2,
    comidas: [{ comida: 'almuerzo', semana: 1, dia: 'lunes', opciones: [{ nombre: 'Plato', elementos }] }],
    ...extra,
  })
}
const build = (f: DietFile, hasPreviousDiet = false) =>
  buildImportDraft(f, CATALOG, { today: '2026-11-01', hasPreviousDiet, newId: counter() })

describe('buildImportDraft', () => {
  it('reutiliza los platos del catálogo y ignora su receta', () => {
    const recipe = { nombre: 'LENTEJAS con verduras', ingredientes: [{ alimento: 'Tomate', papel: 'proteina_principal' }] }
    const draft = build(file({ platos_nuevos: [recipe] }))
    expect(draft.newDishes).toEqual([])
    expect(draft.reusedDishIds).toEqual(['d-lentejas'])
    expect(draft.slots[0].options[0].items[0].target).toEqual({ kind: 'dish', id: 'd-lentejas' })
  })

  it('varias principales: su % si lo trae y, si no, a partes iguales; una sola vale 100', () => {
    const recipe = (nombre: string, porcentajes: [number?, number?]) => ({
      nombre,
      ingredientes: [
        { alimento: 'Tomate', papel: 'proteina_principal', ...(porcentajes[0] ? { porcentaje: porcentajes[0] } : {}) },
        { alimento: 'Arroz basmati', papel: 'proteina_principal', ...(porcentajes[1] ? { porcentaje: porcentajes[1] } : {}) },
        { alimento: 'Pechuga de pollo', papel: 'hidrato_principal' },
      ],
    })
    const draft = build(file({ platos_nuevos: [recipe('Con reparto', [40, 60]), recipe('Sin reparto', [])] }))
    const shares = (index: number) => draft.newDishes[index].draft.ingredients.map((item) => item.share)
    expect(shares(0)).toEqual(['40', '60', '100'])
    expect(shares(1)).toEqual(['50', '50', '100'])
  })

  it('el rango por ración llega al borrador solo en las principales', () => {
    const recipe = {
      nombre: 'Lentejas',
      ingredientes: [
        { alimento: 'Pechuga de pollo', papel: 'proteina_principal', racion_min_g: 100, racion_max_g: '180,5' },
        { alimento: 'Arroz basmati', papel: 'hidrato_principal' },
        { alimento: 'Tomate', papel: 'basico' },
      ],
    }
    const ingredients = build(file({ platos_nuevos: [recipe] })).newDishes[0].draft.ingredients
    expect(ingredients.map((item) => [item.minG, item.maxG])).toEqual([['100', '180,5'], ['', ''], ['', '']])
  })

  it('el corte que dice la dieta llega al borrador, en minúsculas, y sin él queda vacío', () => {
    const recipe = {
      nombre: 'Lentejas con pollo',
      ingredientes: [
        { alimento: 'Pechuga de pollo', papel: 'proteina_principal', corte: ' En Dados ' },
        { alimento: 'Arroz basmati', papel: 'hidrato_principal', corte: null },
        { alimento: 'Tomate', papel: 'basico' },
      ],
    }
    const ingredients = build(file({ platos_nuevos: [recipe] })).newDishes[0].draft.ingredients
    expect(ingredients.map((item) => item.prep)).toEqual(['en dados', '', ''])
  })

  it('tres principales sin % suman exactamente 100', () => {
    const recipe = {
      nombre: 'Triple',
      ingredientes: ['Tomate', 'Arroz basmati', 'Pechuga de pollo'].map((alimento) => ({ alimento, papel: 'proteina_principal' })),
    }
    const shares = build(file({ platos_nuevos: [recipe] })).newDishes[0].draft.ingredients.map((item) => item.share)
    expect(shares).toEqual(['33,33', '33,33', '33,34'])
  })

  it('un bloque que repite otro sale con sus mismas opciones y claves propias', () => {
    const base = file().comidas[0]
    const draft = build(
      file({ comidas: [base, { comida: 'almuerzo', semana: 2, dia: 'lunes', opciones: [], repite: { semana: 1, dia: 'lunes' } }] }),
    )
    const [source, copy] = draft.slots
    expect(copy).toMatchObject({ week: 2, weekday: 1, isFree: false })
    expect(copy.options.map((option) => [option.name, option.items.map((item) => item.target)])).toEqual(
      source.options.map((option) => [option.name, option.items.map((item) => item.target)]),
    )
    expect(copy.options[0].key).not.toBe(source.options[0].key)
    expect(copy.options[0].items[0].key).not.toBe(source.options[0].items[0].key)
  })

  it('el plato nuevo lleva sus pasos y uno que ya existe no los cambia', () => {
    const recipe = (nombre: string, pasos?: string[]) => ({
      nombre,
      ...(pasos ? { pasos } : {}),
      ingredientes: [{ alimento: 'Tomate', papel: 'proteina_principal' }],
    })
    const draft = build(
      file({ platos_nuevos: [recipe('Guiso', ['Cuece', 'Sirve']), recipe('Sopa'), recipe('Lentejas con verduras', ['Otro'])] }),
    )
    expect(draft.newDishes.map((dish) => [dish.draft.name, dish.draft.steps])).toEqual([
      ['Guiso', ['Cuece', 'Sirve']],
      ['Sopa', []],
    ])
  })

  it('ignora un alimento nuevo que ya existe con otras mayúsculas o acentos', () => {
    const food = { nombre: 'pechuga DE pollo', tipo: 'proteina', kcal: 1, proteina: 1, hidratos: 1, grasa: 1, tienda: 'otra', ubicacion: 'nevera' }
    expect(build(file({ alimentos_nuevos: [food] })).newFoods).toEqual([])
  })

  it('crea alimentos y unidades nuevas, con el primero ganando en duplicados', () => {
    const food = (kcal: number) => ({ nombre: 'Curry', tipo: 'Otro', kcal, proteina: 14, hidratos: 40, grasa: 14, tienda: 'Mercadona', ubicacion: 'Despensa', basico: true })
    const units = [
      { alimento: 'Curry', nombre: 'pizca', gramos: 1 },
      { alimento: 'Pan integral', nombre: 'tostada', gramos: 30 },
      { alimento: 'pan integral', nombre: 'Tostada', gramos: 30 },
      { alimento: 'Pan integral', nombre: 'mini bocadillo', gramos: 50 },
      { alimento: 'Desconocido', nombre: 'x', gramos: 1 },
    ]
    const draft = build(file({ alimentos_nuevos: [food(300), food(800)], unidades_nuevas: units }))
    expect(draft.newFoods).toHaveLength(1)
    expect(draft.newFoods[0]).toMatchObject({ name: 'Curry', category: 'other', store: 'mercadona', location: 'pantry', kcal: '300', isStaple: true })
    expect(draft.newFoods[0].units.map((unit) => unit.name)).toEqual(['pizca'])
    expect(draft.newUnits).toEqual([{ id: expect.any(String), foodId: 'f-pan', name: 'tostada', grams: 30 }])
  })

  it('marca como no encontrados los nombres desconocidos', () => {
    const draft = build(file({}, [{ plato: 'Misterio' }, { alimento: 'Pollo troceado', cantidad: 100 }]))
    const [dish, foodItem] = draft.slots[0].options[0].items
    expect(dish.target).toEqual({ kind: 'missingDish', name: 'Misterio' })
    expect(foodItem.target).toEqual({ kind: 'missingFood', name: 'Pollo troceado' })
    expect(foodItem.amount).toBe(100)
  })

  it('convierte la receta de un plato nuevo y guarda lo que no resuelve', () => {
    const recipe = {
      nombre: 'Curry',
      apto_tanda: true,
      ingredientes: [
        { alimento: 'Pechuga de pollo', papel: 'proteina_principal', cantidad: 200 },
        { alimento: 'Arroz basmati', papel: 'hidrato_principal' },
        { alimento: 'Tomate', papel: 'periferico', cantidad: '1,5', unidad: 'ud', base: 'tanda' },
        { alimento: 'Tomate', papel: 'basico', cantidad: 2, unidad: 'rodaja' },
        { alimento: 'Coco raro', papel: 'basico', cantidad: 1, unidad: 'lata' },
        { alimento: 'Pan integral', papel: 'periferico', cantidad: 50, base: 'racion', cuenta_kcal: true },
      ],
    }
    const draft = build(file({ platos_nuevos: [recipe] }, [{ plato: 'Curry' }]))
    const [created] = draft.newDishes
    expect(draft.slots[0].options[0].items[0].target).toEqual({ kind: 'dish', id: created.draft.id })
    expect(draft.reusedDishIds).toEqual([])
    expect(created.draft).toMatchObject({ name: 'Curry', batchFriendly: true, fridgeDays: '3' })
    const [protein, carb, tomato, sliced, unknown, bread] = created.draft.ingredients
    expect(protein).toMatchObject({ foodId: 'f-pollo', role: 'main_protein', amount: '' })
    expect(carb).toMatchObject({ foodId: 'f-arroz', role: 'main_carb' })
    expect(tomato).toMatchObject({ foodId: 'f-tomate', unitId: 'u-ud', amount: '1,5', basis: 'batch' })
    expect(created.sources[sliced.key]).toEqual({ food: null, unit: 'rodaja' })
    expect(unknown.foodId).toBe('')
    expect(created.sources[unknown.key]).toEqual({ food: 'Coco raro', unit: 'lata' })
    expect(bread).toMatchObject({ foodId: 'f-pan', countsKcal: true, basis: 'serving' })
    expect(created.sources[bread.key]).toBeUndefined()
  })

  it('cuenta en kcal los periféricos por defecto, no los básicos, y respeta lo explícito', () => {
    const recipe = {
      nombre: 'Tostada',
      ingredientes: [
        { alimento: 'Pechuga de pollo', papel: 'proteina_principal' },
        { alimento: 'Pan integral', papel: 'periferico', cantidad: 50, base: 'racion' },
        { alimento: 'Tomate', papel: 'basico', cantidad: 1, unidad: 'ud' },
        { alimento: 'Tomate', papel: 'periferico', cantidad: 1, unidad: 'ud', base: 'racion', cuenta_kcal: false },
        { alimento: 'Pan integral', papel: 'basico', cantidad: 5, cuenta_kcal: true },
      ],
    }
    const [created] = build(file({ platos_nuevos: [recipe] }, [{ plato: 'Tostada' }])).newDishes
    expect(created.draft.ingredients.map((item) => item.countsKcal)).toEqual([false, true, false, false, true])
  })

  it('pone la vigencia por defecto', () => {
    expect(build(file({ nombre: 'Mi dieta' }))).toMatchObject({ name: 'Mi dieta · 2 nov – 15 nov', fileTitle: 'Mi dieta', fileWeeks: 2, startsOn: '2026-11-02', firstMeal: 'breakfast', rotationWeeks: 2 })
    const next = build(file(), true)
    expect(next.firstMeal).toBe('dinner')
    expect(next.name).toBe('Dieta 2 nov – 15 nov')
  })

  it('traduce comidas, días y comidas libres, y no muta el archivo ni el catálogo', () => {
    const input = file({
      comidas: [
        { comida: 'Cena', semana: 2, dia: 'Sábado', libre: true },
        { comida: 'desayuno', opciones: [{ nombre: 'A', elementos: [{ alimento: 'Tomate', cantidad: 1, unidad: 'g' }] }] },
      ],
    })
    const before = structuredClone(input)
    const catalogBefore = structuredClone(CATALOG)
    const draft = build(input)
    expect(draft.slots[0]).toMatchObject({ meal: 'dinner', week: 2, weekday: 6, isFree: true, options: [] })
    expect(draft.slots[1]).toMatchObject({ meal: 'breakfast', week: null, weekday: null })
    expect(draft.slots[1].options[0].items[0].unitName).toBeNull()
    expect(input).toEqual(before)
    expect(CATALOG).toEqual(catalogBefore)
  })
})

describe('findUnit, unitsOfFood y allFoods', () => {
  const units = [{ id: 'u1', name: 'Tostada' }]
  it('distingue gramos, unidades y desconocidas', () => {
    expect(findUnit(units, null)).toEqual({ kind: 'grams' })
    expect(findUnit(units, ' Gr ')).toEqual({ kind: 'grams' })
    expect(findUnit(units, 'tostada')).toEqual({ kind: 'unit', id: 'u1' })
    expect(findUnit(units, 'rodaja')).toBeNull()
  })

  it('junta las unidades del catálogo, las nuevas y las de alimentos nuevos', () => {
    const extra = {
      id: 'f-new',
      name: 'Curry',
      category: 'other' as const,
      kcal: 'x',
      protein: '',
      carbs: '',
      fat: '',
      store: 'other' as const,
      location: 'pantry' as const,
      isStaple: false,
      keeping: 'freezes' as const,
      stockMode: 'weighed' as const,
      openDays: '',
      thawNeeded: true,
      openedLocation: '' as const,
      maxServingG: '',
      mainKind: '' as const,
      portionStepG: '',
      portionUnit: '',
      purchaseStepG: '',
      purchaseUnit: '',
      mercadonaProduct: null,
      units: [{ key: 'k', id: 'u-new', name: 'pizca', grams: '1' }],
      origin: 'ai' as const,
      replacement: null,
    }
    const draft = { ...build(file()), newFoods: [extra], newUnits: [{ id: 'u-x', foodId: 'f-pan', name: 'tostada', grams: 30 }] }
    expect(unitsOfFood(draft, CATALOG, 'f-pan').map((unit) => unit.name)).toEqual(['mini bocadillo', 'tostada'])
    const all = allFoods(draft, CATALOG)
    expect(all).toHaveLength(5)
    expect(all.find((item) => item.id === 'f-new')).toMatchObject({ kcal: 0, units: [{ id: 'u-new', name: 'pizca', grams: 1 }] })
    expect(all.find((item) => item.id === 'f-pan')?.units).toHaveLength(2)
  })
})

describe('buildImportDraft: alternativas y conservación', () => {
  const bread = {
    alimento: 'Pan integral',
    cantidad: 1,
    unidad: 'tostada',
    alternativas: [{ alimento: 'Pan de centeno', cantidad: 40 }],
  }

  it('cada «o» son filas seguidas con el mismo grupo y solo la primera elegida', () => {
    const draft = build(file({}, [bread, { alimento: 'Tomate' }, { alimento: 'Yogur', alternativas: [{ alimento: 'Kéfir' }] }]))
    const { items } = draft.slots[0].options[0]
    expect(items.map((item) => [item.altGroup, item.selected, item.amount])).toEqual([
      [1, true, 1],
      [1, false, 40],
      [null, true, null],
      [2, true, null],
      [2, false, null],
    ])
    expect(new Set(items.map((item) => item.key)).size).toBe(5)
  })

  it('las alternativas de plato se resuelven como cualquier plato y cuentan como reutilizadas', () => {
    const draft = build(file({}, [{ plato: 'No existe', alternativas: [{ plato: 'Lentejas con verduras' }] }]))
    expect(draft.slots[0].options[0].items.map((item) => item.target)).toEqual([
      { kind: 'missingDish', name: 'No existe' },
      { kind: 'dish', id: 'd-lentejas' },
    ])
    expect(draft.reusedDishIds).toEqual(['d-lentejas'])
  })

  it('propone la conservación de cada alimento nuevo y, sin dato, «se congela»', () => {
    const food = (nombre: string, conservacion?: string) => ({
      nombre, tipo: 'otro', kcal: 1, proteina: 0, hidratos: 0, grasa: 0, tienda: 'mercadona', ubicacion: 'nevera', conservacion,
    })
    const draft = build(file({ alimentos_nuevos: [food('A', 'semanal'), food('B', 'aguanta'), food('C', 'se_congela'), food('D')] }))
    expect(draft.newFoods.map((item) => item.keeping)).toEqual(['weekly', 'keeps', 'freezes', 'freezes'])
  })

  it('lleva el tipo de ración que propone Gemini al borrador, y sin tipo queda vacío', () => {
    const food = (nombre: string, tipo_principal?: string) => ({
      nombre, tipo: 'proteina', kcal: 1, proteina: 20, hidratos: 0, grasa: 1, tienda: 'carniceria', ubicacion: 'nevera', tipo_principal,
    })
    const draft = build(file({ alimentos_nuevos: [food('A', 'queso_graso'), food('B', 'seco'), food('C')] }))
    expect(draft.newFoods.map((item) => item.mainKind)).toEqual(['fatty_cheese', 'dry_carb', ''])
  })

  it('propone «cómo se gasta» y «abierto dura» de cada alimento nuevo, como al crearlo a mano', () => {
    const food = (nombre: string, tipo: string, tienda: string, ubicacion: string) => ({
      nombre, tipo, kcal: 1, proteina: 0, hidratos: 0, grasa: 0, tienda, ubicacion,
    })
    const draft = build(
      file({
        alimentos_nuevos: [
          food('Calabacín', 'otro', 'fruteria', 'nevera'),
          food('Pechuga', 'proteina', 'carniceria', 'nevera'),
          food('Mayonesa', 'otro', 'mercadona', 'nevera'),
          food('Plátano', 'otro', 'fruteria', 'despensa'),
        ],
      }),
    )
    expect(draft.newFoods.map((item) => [item.stockMode, item.openDays])).toEqual([
      // En «hay / no hay», los días de «Dura en casa» (#280).
      ['presence', '7'],
      ['weighed', '2'],
      ['by_pack', ''],
      ['presence', '5'],
    ])
  })

  it('empieza sin café con leche', () => {
    expect(build(file()).breakfastDrink).toBeNull()
  })
})
