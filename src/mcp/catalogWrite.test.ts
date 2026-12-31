import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import type { Food } from '@/lib/foods'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import { shoppingNeedsFor } from '@/lib/shoppingAssemble'
import type { ShoppingStatic, ShoppingStock } from '@/lib/shoppingWeek'
import type { DayData } from '@/lib/today'
import { DAY, dayData } from '@/test/dayData'
import { dishItem, foodItem, FOODS, main, makeDish, makeFood, option } from '@/test/dayFixtures'
import {
  createDishTool,
  createFoodTool,
  createOwnOptionTool,
  searchMercadonaTool,
  type CatalogData,
  type CreateFoodInput,
} from './tools/catalogWrite'
import { assignOwnOption } from './tools/planWrite'

const rpc = vi.fn()
vi.mock('./writeClient', () => ({ writeRpc: (...args: unknown[]) => rpc(...args) }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const OWNER = { userId: 'u1', householdId: 'h1' }
const NOW = new Date(`${DAY}T16:00:00`)

beforeEach(() => {
  rpc.mockReset()
  rpc.mockResolvedValue({ data: { created: true, id: 'nuevo-id', name: 'Nuevo' }, error: null })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

const product = (extra: Partial<MercadonaProduct & { published: boolean }> = {}): MercadonaProduct & { published: boolean } => ({
  id: '12345',
  name: 'Hamburguesa de espinacas',
  packaging: 'Bandeja',
  thumbnailUrl: 'https://prod-mercadona.imgix.net/images/12345.jpg',
  sizeFormat: 'kg',
  unitSize: 0.4,
  totalUnits: 4,
  unitName: 'ud.',
  packSize: 0.1,
  drainedWeight: null,
  approx: false,
  isPack: true,
  ean: null,
  categoryId: null,
  published: true,
  ...extra,
})

const HAMBURGUESA = makeFood('f-hamburguesa', 'Hamburguesa de espinacas', 150, 12, 8, 7, {
  category: 'protein',
  units: [{ id: 'u-hamburguesa', name: 'Hamburguesa', grams: 100 }],
  portionUnitId: 'u-hamburguesa',
})
const PLATO_HAMBURGUESA = makeDish('d-hamburguesa', 'Hamburguesa de espinacas con lentejas', [
  main(HAMBURGUESA, 'main_protein'),
  main(FOODS.lentejas, 'main_carb'),
])

const catalog = (extra: Partial<CatalogData> = {}): CatalogData => {
  const data = dayData()
  return {
    foods: [...data.foods, HAMBURGUESA],
    dishes: [...data.dishes, PLATO_HAMBURGUESA],
    ownOptions: [],
    ...extra,
  }
}
const load = (data: CatalogData = catalog()) => async () => data

describe('buscar en Mercadona por el MCP', () => {
  it('devuelve como máximo 5 candidatos con foto y sin precio ni macros', async () => {
    const many = Array.from({ length: 8 }, (_, index) => product({ id: String(10000 + index) }))
    const out = await searchMercadonaTool({ texto: 'hamburguesa', limite: 5 }, async (_q, limit) => many.slice(0, limit))
    expect(out.candidatos).toHaveLength(5)
    expect(out.candidatos[0]).toMatchObject({
      id: '10000',
      nombre: 'Hamburguesa de espinacas',
      thumbnail_url: 'https://prod-mercadona.imgix.net/images/12345.jpg',
      con_imagen: true,
      gramos_unidad_compra: 400,
    })
    expect(JSON.stringify(out)).not.toMatch(/precio|kcal|proteina/)
  })

  it('sin imagen lo señala y sin resultados devuelve lista vacía, no error', async () => {
    const noImage = await searchMercadonaTool({ texto: 'hamburguesa' }, async () => [product({ thumbnailUrl: null })])
    expect(noImage.candidatos[0]).toMatchObject({ thumbnail_url: null, con_imagen: false })
    expect(noImage.aviso).toContain('no tiene imagen')
    const empty = await searchMercadonaTool({ texto: 'nada parecido' }, async () => [])
    expect(empty.candidatos).toEqual([])
    expect(empty.aviso).toContain('Sin resultados')
  })

  it('sin ámbito busca comida y con «household» o «all» pasa ese ámbito a la búsqueda', async () => {
    const scopes: string[] = []
    const search = async (_q: string, _limit: number, scope: string) => {
      scopes.push(scope)
      return [product()]
    }
    await searchMercadonaTool({ texto: 'hamburguesa' }, search)
    await searchMercadonaTool({ texto: 'toallitas bebé', ambito: 'household' }, search)
    await searchMercadonaTool({ texto: 'lavaparabrisas', ambito: 'all' }, search)
    expect(scopes).toEqual(['food', 'household', 'all'])
  })

  it('en productos «ud» los gramos quedan sin constar', async () => {
    const out = await searchMercadonaTool({ texto: 'huevos' }, async () => [
      product({ sizeFormat: 'ud', unitSize: 12, drainedWeight: null }),
    ])
    expect(out.candidatos[0].gramos_unidad_compra).toBeNull()
  })
})

const foodInput = (extra: Partial<CreateFoodInput> = {}): CreateFoodInput => ({
  nombre: 'Hamburguesa de espinacas',
  categoria: 'protein',
  kcal: 150,
  proteina_g: 12,
  hidratos_g: 8,
  grasa_g: 7,
  tienda: 'mercadona',
  sitio: 'fridge',
  basico_despensa: false,
  conservacion: 'weekly',
  como_se_gasta: 'units',
  unidad_racion: { nombre: 'Hamburguesa', gramos: 100 },
  ...extra,
})

describe('crear un alimento por el MCP', () => {
  it('crea con la validación de la ficha: «por unidades» es weighed + unidad contable', async () => {
    const out = await createFoodTool(OWNER, foodInput(), { load: load(catalog({ foods: dayData().foods })) })
    expect(out).toMatchObject({ hecho: true })
    const [name, args] = rpc.mock.calls[0]
    expect(name).toBe('mcp_create_food')
    expect(args.food).toMatchObject({
      name: 'Hamburguesa de espinacas',
      category: 'protein',
      kcal_100g: 150,
      stock_mode: 'weighed',
      portion_unit: 'Hamburguesa',
    })
    expect(args.units).toEqual([{ name: 'Hamburguesa', grams: 100 }])
  })

  it('vincula el producto de Mercadona y pone su formato si se pide expresamente', async () => {
    const out = await createFoodTool(
      OWNER,
      foodInput({ mercadona_producto_id: '12345', usar_formato_mercadona: true }),
      { load: load(catalog({ foods: dayData().foods })), loadProduct: async () => product() },
    )
    expect(out).toMatchObject({ hecho: true, detalle: { mercadona_producto_id: '12345', se_compra_por: 'Bandeja' } })
    const args = rpc.mock.calls[0][1]
    expect(args.food).toMatchObject({ mercadona_product_id: '12345', purchase_unit: 'Bandeja' })
    expect(args.units).toContainEqual({ name: 'Bandeja', grams: 400 })
  })

  it('duplicado por nombre normalizado devuelve el existente sin escribir', async () => {
    const out = await createFoodTool(OWNER, foodInput({ nombre: 'hamburguesa de espinacas' }), { load: load() })
    expect(out).toMatchObject({ hecho: false, detalle: { ya_existia: true, alimento: { id: HAMBURGUESA.id } } })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('producto ya vinculado a otro alimento avisa y no escribe; con el sí expreso, vincula también', async () => {
    const linked: Food = { ...FOODS.pollo, mercadonaProduct: product() }
    const data = catalog({ foods: [...dayData().foods.filter((food) => food.id !== FOODS.pollo.id), linked] })
    const deps = { load: load(data), loadProduct: async () => product() }
    const out = await createFoodTool(OWNER, foodInput({ mercadona_producto_id: '12345' }), deps)
    expect(out).toMatchObject({ hecho: false, detalle: { producto_ya_vinculado: true } })
    expect(rpc).not.toHaveBeenCalled()
    const allowed = await createFoodTool(
      OWNER,
      foodInput({ mercadona_producto_id: '12345', vincular_aunque_ya_vinculado: true }),
      deps,
    )
    expect(allowed).toMatchObject({ hecho: true })
    expect(rpc.mock.calls[0][1].allow_linked).toBe(true)
  })

  it('producto retirado o sin gramos para el formato: error claro sin crear a medias', async () => {
    const deps = (found: ReturnType<typeof product> | null) => ({
      load: load(catalog({ foods: dayData().foods })),
      loadProduct: async () => found,
    })
    expect(
      await createFoodTool(OWNER, foodInput({ mercadona_producto_id: '12345' }), deps(product({ published: false }))),
    ).toMatchObject({ hecho: false, motivo: expect.stringContaining('ya no está publicado') })
    expect(
      await createFoodTool(
        OWNER,
        foodInput({ mercadona_producto_id: '12345', usar_formato_mercadona: true }),
        deps(product({ sizeFormat: 'ud', unitSize: 4 })),
      ),
    ).toMatchObject({ hecho: false, motivo: expect.stringContaining('sin inventarlo') })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('macros imposibles y «por unidades» sin unidad se rechazan sin escribir', async () => {
    const deps = { load: load(catalog({ foods: dayData().foods })) }
    expect(await createFoodTool(OWNER, foodInput({ proteina_g: 60, hidratos_g: 40, grasa_g: 20 }), deps)).toMatchObject({
      hecho: false,
      motivo: expect.stringContaining('100 g'),
    })
    expect(await createFoodTool(OWNER, foodInput({ unidad_racion: undefined }), deps)).toMatchObject({
      hecho: false,
      motivo: expect.stringContaining('unidad'),
    })
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('crear un plato por el MCP', () => {
  const dishInput = {
    nombre: 'Hamburguesa de espinacas con lentejas',
    admite_tandas: false,
    dias_nevera: 3,
    ingredientes: [
      { alimento: 'Hamburguesa de espinacas', rol: 'main_protein' as const },
      { alimento: 'Lentejas', rol: 'main_carb' as const },
      { alimento: 'Zanahoria', rol: 'peripheral' as const, cantidad: 1, unidad: 'ud', base: 'serving' as const },
    ],
  }

  it('crea la variante sin tocar la receta original', async () => {
    const data = catalog({ dishes: dayData().dishes })
    const out = await createDishTool(OWNER, dishInput, { load: load(data) })
    expect(out).toMatchObject({ hecho: true })
    const [name, args] = rpc.mock.calls[0]
    expect(name).toBe('mcp_create_dish')
    expect(args.dish).toMatchObject({ name: dishInput.nombre, fridge_days: 3 })
    expect(args.ingredients).toHaveLength(3)
    expect(args.ingredients[0]).toMatchObject({ food_id: HAMBURGUESA.id, role: 'main_protein', amount: null })
    expect(args.ingredients[2]).toMatchObject({ role: 'peripheral', amount: 1, basis: 'serving' })
  })

  it('duplicado, ingrediente inexistente, repetido y periférico sin cantidad/base se rechazan', async () => {
    expect(await createDishTool(OWNER, dishInput, { load: load() })).toMatchObject({
      hecho: false,
      detalle: { ya_existia: true },
    })
    const data = catalog({ dishes: dayData().dishes })
    const missing = { ...dishInput, ingredientes: [{ alimento: 'Caviar', rol: 'main_protein' as const }] }
    expect(await createDishTool(OWNER, missing, { load: load(data) })).toMatchObject({
      hecho: false,
      motivo: expect.stringContaining('crear_alimento'),
    })
    const repeated = {
      ...dishInput,
      ingredientes: [dishInput.ingredientes[2], dishInput.ingredientes[2]],
    }
    expect(await createDishTool(OWNER, repeated, { load: load(data) })).toMatchObject({
      hecho: false,
      motivo: expect.stringContaining('dos veces'),
    })
    const noAmount = {
      ...dishInput,
      ingredientes: [{ alimento: 'Zanahoria', rol: 'peripheral' as const, base: 'serving' as const }],
    }
    expect(await createDishTool(OWNER, noAmount, { load: load(data) })).toMatchObject({
      hecho: false,
      motivo: expect.stringContaining('cantidad'),
    })
    const badUnit = {
      ...dishInput,
      ingredientes: [
        { alimento: 'Zanahoria', rol: 'peripheral' as const, cantidad: 1, unidad: 'puñado', base: 'serving' as const },
      ],
    }
    expect(await createDishTool(OWNER, badUnit, { load: load(data) })).toMatchObject({
      hecho: false,
      motivo: expect.stringContaining('no tiene una unidad'),
    })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('repartos que no suman 100 se rechazan', async () => {
    const data = catalog({ dishes: dayData().dishes })
    const out = await createDishTool(
      OWNER,
      {
        ...dishInput,
        ingredientes: [
          { alimento: 'Hamburguesa de espinacas', rol: 'main_protein' as const, porcentaje: 40 },
          { alimento: 'Pechuga de pollo', rol: 'main_protein' as const, porcentaje: 40 },
          { alimento: 'Lentejas', rol: 'main_carb' as const },
        ],
      },
      { load: load(data) },
    )
    expect(out).toMatchObject({ hecho: false, motivo: expect.stringContaining('100') })
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('crear una opción propia por el MCP', () => {
  it('almuerzo con plato de proteína e hidrato principales', async () => {
    const out = await createOwnOptionTool(
      OWNER,
      { nombre: 'Hamburguesa del domingo', comida: 'lunch', elementos: [{ plato: PLATO_HAMBURGUESA.name }] },
      { load: load() },
    )
    expect(out).toMatchObject({ hecho: true })
    const [name, args] = rpc.mock.calls[0]
    expect(name).toBe('mcp_create_own_option')
    expect(args).toMatchObject({ for_meal: 'lunch', items: [{ dish_id: PLATO_HAMBURGUESA.id }] })
  })

  it('sin hidrato principal, con suelto en almuerzo o duplicada: no escribe', async () => {
    const soloProteina = makeDish('d-solo', 'Solo hamburguesa', [main(HAMBURGUESA, 'main_protein')])
    const data = catalog({ dishes: [...dayData().dishes, PLATO_HAMBURGUESA, soloProteina] })
    expect(
      await createOwnOptionTool(OWNER, { nombre: 'X', comida: 'lunch', elementos: [{ plato: 'Solo hamburguesa' }] }, { load: load(data) }),
    ).toMatchObject({ hecho: false, motivo: expect.stringContaining('hidrato') })
    expect(
      await createOwnOptionTool(
        OWNER,
        {
          nombre: 'X',
          comida: 'lunch',
          elementos: [{ plato: PLATO_HAMBURGUESA.name }, { alimento: 'Yogur natural', cantidad: 125, base: 'serving' }],
        },
        { load: load(data) },
      ),
    ).toMatchObject({ hecho: false, motivo: expect.stringContaining('alimentos sueltos') })
    const withOwn = catalog({
      ownOptions: [
        { id: 'own1', meal: 'lunch', name: 'Hamburguesa del domingo', description: null, items: [], createdAt: '', updatedAt: '' },
      ],
    })
    expect(
      await createOwnOptionTool(
        OWNER,
        { nombre: 'hamburguesa del domingo', comida: 'lunch', elementos: [{ plato: PLATO_HAMBURGUESA.name }] },
        { load: load(withOwn) },
      ),
    ).toMatchObject({ hecho: false, detalle: { ya_existia: true } })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('alimento suelto en merienda con cantidad por ración explícita; sin cantidad válida, no', async () => {
    const out = await createOwnOptionTool(
      OWNER,
      {
        nombre: 'Yogur con pan',
        comida: 'snack',
        elementos: [
          { alimento: 'Yogur natural', cantidad: 125, base: 'serving' },
          { alimento: 'Pan integral', cantidad: 1, unidad: 'tostada', base: 'serving' },
        ],
      },
      { load: load() },
    )
    expect(out).toMatchObject({ hecho: true })
    expect(rpc.mock.calls[0][1].items).toEqual([
      { food_id: FOODS.yogur.id, amount: 125, unit_id: null },
      { food_id: FOODS.pan.id, amount: 1, unit_id: 'u-tostada' },
    ])
    rpc.mockClear()
    expect(
      await createOwnOptionTool(
        OWNER,
        { nombre: 'Yogur', comida: 'snack', elementos: [{ alimento: 'Yogur natural', cantidad: 0, base: 'serving' }] },
        { load: load() },
      ),
    ).toMatchObject({ hecho: false, motivo: expect.stringContaining('cantidad por ración') })
    expect(rpc).not.toHaveBeenCalled()
  })
})

// Día con la opción propia materializada en el almuerzo, junto a la de la dieta.
function dayWithOwn(extra: Partial<DayData> = {}): DayData {
  const data = dayData(extra)
  const diet = data.dietsById.get(data.diets[0].id)!
  const own = { ...option('Hamburguesa del domingo', [dishItem(PLATO_HAMBURGUESA)]), id: 'o-propia', own: true, ownOptionId: 'own1' }
  const slots = diet.slots.map((slot) =>
    slot.meal === 'lunch' ? { ...slot, options: [...slot.options, own], allOptions: [...slot.allOptions, own] } : slot,
  )
  return {
    ...data,
    foods: [...data.foods, HAMBURGUESA],
    dishes: [...data.dishes, PLATO_HAMBURGUESA],
    dietsById: new Map([[diet.id, { ...diet, slots }]]),
  }
}
const ownLoader = async () => [{ id: 'own1', meal: 'lunch' as const, name: 'Hamburguesa del domingo' }]
const assignDeps = (data: DayData = dayWithOwn(), bought: Set<string> = new Set()) => ({
  loadDay: async () => ({ data, error: null }),
  loadOwnOptions: ownLoader,
  loadBoughtFoodIds: async () => bought,
})

describe('asignar una opción propia por el MCP', () => {
  it('para la casa sustituye el pollo del almuerzo y dice cómo deshacer', async () => {
    const out = await assignOwnOption(
      OWNER,
      { comida: 'lunch', opcion: 'Hamburguesa del domingo', para: 'casa' },
      NOW,
      assignDeps(),
    )
    expect(out).toMatchObject({
      hecho: true,
      detalle: { ahora: 'Hamburguesa del domingo', para: 'la casa', antes: 'Lentejas con pollo' },
    })
    expect(rpc).toHaveBeenCalledWith(
      'mcp_assign_own_option',
      expect.objectContaining({ option_id: 'o-propia', for_house: true, on_date: DAY, which_meal: 'lunch' }),
    )
  })

  it('por defecto solo para quien habla; repetir la asignación no escribe nada', async () => {
    const out = await assignOwnOption(OWNER, { comida: 'lunch', opcion: 'Hamburguesa del domingo', para: 'yo' }, NOW, assignDeps())
    expect(out).toMatchObject({ hecho: true, detalle: { para: 'solo yo' } })
    expect(rpc.mock.calls[0][1].for_house).toBe(false)
    rpc.mockClear()
    const already = dayWithOwn({ plan: { choices: [{ date: DAY, meal: 'lunch', optionId: 'o-propia' }], personChoices: [], away: [], batches: [] } })
    const again = await assignOwnOption(
      OWNER,
      { comida: 'lunch', opcion: 'Hamburguesa del domingo', para: 'casa' },
      NOW,
      assignDeps(already),
    )
    expect(again).toMatchObject({ hecho: true, detalle: { ya_estaba: true } })
    expect(rpc).not.toHaveBeenCalled()
  })

  // Sonda del revisor: mi elección personal coincide con la de la casa y asigno la propia para la casa.
  // La casa cambia pero mi fila personal sigue en la antigua: tiene que avisar, no callar.
  it('avisa si mi elección personal era la misma que la de la casa y asigno otra para la casa', async () => {
    const houseId = dayWithOwn().dietsById.get(dayWithOwn().diets[0].id)!.slots.find((slot) => slot.meal === 'lunch')!
      .options[0].id
    const sameAsHouse = dayWithOwn({
      plan: {
        choices: [],
        personChoices: [{ date: DAY, meal: 'lunch', userId: 'u1', optionId: houseId }],
        away: [],
        batches: [],
      },
    })
    const out = await assignOwnOption(
      OWNER,
      { comida: 'lunch', opcion: 'Hamburguesa del domingo', para: 'casa' },
      NOW,
      assignDeps(sameAsHouse),
    )
    expect(out).toMatchObject({
      hecho: true,
      detalle: { ahora: 'Hamburguesa del domingo', aviso: expect.stringContaining('Lentejas con pollo') },
    })
    // Sin elección personal no hay aviso: sigo a la casa. Y si la mía ya es la asignada, tampoco.
    const plain = await assignOwnOption(
      OWNER,
      { comida: 'lunch', opcion: 'Hamburguesa del domingo', para: 'casa' },
      NOW,
      assignDeps(),
    )
    expect((plain.detalle as { aviso?: string }).aviso).toBeUndefined()
    const mineIsPicked = dayWithOwn({
      plan: {
        choices: [],
        personChoices: [{ date: DAY, meal: 'lunch', userId: 'u1', optionId: 'o-propia' }],
        away: [],
        batches: [],
      },
    })
    const mine = await assignOwnOption(
      OWNER,
      { comida: 'lunch', opcion: 'Hamburguesa del domingo', para: 'casa' },
      NOW,
      assignDeps(mineIsPicked),
    )
    expect((mine.detalle as { aviso?: string }).aviso).toBeUndefined()
  })

  it('«ya estaba» para la casa avisa si mi elección personal es otra', async () => {
    const houseId = dayWithOwn().dietsById.get(dayWithOwn().diets[0].id)!.slots.find((slot) => slot.meal === 'lunch')!
      .options[0].id
    const already = dayWithOwn({
      plan: {
        choices: [{ date: DAY, meal: 'lunch', optionId: 'o-propia' }],
        personChoices: [{ date: DAY, meal: 'lunch', userId: 'u1', optionId: houseId }],
        away: [],
        batches: [],
      },
    })
    const out = await assignOwnOption(
      OWNER,
      { comida: 'lunch', opcion: 'Hamburguesa del domingo', para: 'casa' },
      NOW,
      assignDeps(already),
    )
    expect(out).toMatchObject({
      hecho: true,
      detalle: { ya_estaba: true, aviso: expect.stringContaining('Lentejas con pollo') },
    })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('comida confirmada y fecha fuera de ventana no se asignan', async () => {
    const confirmed = dayWithOwn({
      confirmations: [
        { date: DAY, meal: 'lunch', missing: [], logs: [{ userId: 'u1', status: 'eaten', awaySize: null, macros: null }] },
      ],
    })
    expect(
      await assignOwnOption(OWNER, { comida: 'lunch', opcion: 'Hamburguesa del domingo', para: 'casa' }, NOW, assignDeps(confirmed)),
    ).toMatchObject({ hecho: false, motivo: expect.stringContaining('confirmada') })
    expect(
      await assignOwnOption(
        OWNER,
        { comida: 'lunch', fecha: '2027-03-01', opcion: 'Hamburguesa del domingo', para: 'casa' },
        NOW,
        assignDeps(),
      ),
    ).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('si lo sustituido ya estaba comprado avisa del sobrante y no descompra', async () => {
    const out = await assignOwnOption(
      OWNER,
      { comida: 'lunch', opcion: 'Hamburguesa del domingo', para: 'casa' },
      NOW,
      assignDeps(dayWithOwn(), new Set([FOODS.pollo.id])),
    )
    expect(out).toMatchObject({ hecho: true, detalle: { aviso_sobrante: expect.stringContaining('Pechuga de pollo') } })
  })

  // Caso exacto sintético: almuerzo del domingo 3-1-2027 para la casa, hamburguesa de espinacas
  // 180 g por persona en vez de los filetes de pollo. La cantidad va como rango cerrado por ración
  // (mínimo = máximo = 180) en el plato variante; la receta original no se toca.
  it('caso domingo 3-1-2027: variante de 180 g por persona asignada a la casa', async () => {
    const original = dayData().dishes.find((dish) => dish.ingredients.some((item) => item.foodId === FOODS.pollo.id))!
    const originalBefore = JSON.stringify(original)
    const created = await createDishTool(
      OWNER,
      {
        nombre: 'Hamburguesa de espinacas con lentejas',
        admite_tandas: false,
        dias_nevera: 3,
        ingredientes: [
          { alimento: 'Hamburguesa de espinacas', rol: 'main_protein', minimo_racion_g: 180, maximo_racion_g: 180 },
          { alimento: 'Lentejas', rol: 'main_carb' },
        ],
      },
      { load: load(catalog({ dishes: dayData().dishes })) },
    )
    expect(created).toMatchObject({ hecho: true })
    expect(rpc.mock.calls[0][1].ingredients[0]).toMatchObject({
      food_id: HAMBURGUESA.id,
      role: 'main_protein',
      min_amount: 180,
      max_amount: 180,
    })
    expect(JSON.stringify(original)).toBe(originalBefore)
    rpc.mockClear()
    const out = await assignOwnOption(
      OWNER,
      { comida: 'lunch', fecha: '2027-01-03', opcion: 'Hamburguesa del domingo', para: 'casa' },
      new Date('2026-12-28T12:00:00'),
      assignDeps(),
    )
    expect(out).toMatchObject({ hecho: true, detalle: { ahora: 'Hamburguesa del domingo', para: 'la casa' } })
    expect(rpc).toHaveBeenCalledWith(
      'mcp_assign_own_option',
      expect.objectContaining({ option_id: 'o-propia', for_house: true, on_date: '2027-01-03', which_meal: 'lunch' }),
    )
  })
})

describe('recálculo tras asignar (compra y escalado)', () => {
  const needsOf = (data: DayData) => {
    const statics: ShoppingStatic = {
      monday: '2026-11-02',
      scope: 'week',
      range: { mondays: ['2026-11-02'], dates: [DAY], end: '2026-11-08', canSpan: false },
      data,
      views: [{ date: DAY, view: buildDayView(data, DAY) }],
      before: [],
      after: [],
    }
    const stock: ShoppingStock = { stock: [], purchases: [], presence: new Map(), extras: [], skips: [] }
    return shoppingNeedsFor(statics, stock, DAY).needs
  }

  it('la compra deja de pedir el pollo sustituido y pide la hamburguesa', () => {
    const before = needsOf(dayWithOwn())
    expect(before.get(FOODS.pollo.id)?.grams).toBeGreaterThan(0)
    const after = needsOf(
      dayWithOwn({ plan: { choices: [{ date: DAY, meal: 'lunch', optionId: 'o-propia' }], personChoices: [], away: [], batches: [] } }),
    )
    expect(after.has(FOODS.pollo.id)).toBe(false)
    expect(after.get(HAMBURGUESA.id)?.grams).toBeGreaterThan(0)
    expect(after.get(FOODS.lentejas.id)?.grams).toBeGreaterThan(0)
  })

  it('el alimento suelto por ración escala: solo yo frente a la casa', () => {
    const base = dayData()
    const diet = base.dietsById.get(base.diets[0].id)!
    const own = { ...option('Yogur de la casa', [foodItem(FOODS.yogur, 125)]), id: 'o-yogur', own: true, ownOptionId: 'own2' }
    const slots = diet.slots.map((slot) =>
      slot.meal === 'snack' ? { ...slot, options: [...slot.options, own], allOptions: [...slot.allOptions, own] } : slot,
    )
    const withSlots = { ...base, dietsById: new Map([[diet.id, { ...diet, slots }]]) }
    // La merienda de la dieta ya lleva yogur: se quita de la opción por defecto para medir solo el suelto propio.
    const snack = slots.find((slot) => slot.meal === 'snack')!
    snack.options[0] = { ...snack.options[0], items: [foodItem(FOODS.pan, 30)] }
    snack.allOptions = snack.options
    const mine = needsOf({
      ...withSlots,
      plan: { choices: [], personChoices: [{ date: DAY, meal: 'snack', userId: 'u1', optionId: 'o-yogur' }], away: [], batches: [] },
    })
    const house = needsOf({
      ...withSlots,
      plan: { choices: [{ date: DAY, meal: 'snack', optionId: 'o-yogur' }], personChoices: [], away: [], batches: [] },
    })
    expect(mine.get(FOODS.yogur.id)?.grams).toBe(125)
    expect(house.get(FOODS.yogur.id)?.grams).toBe(250)
  })
})

// Un plato con periférico por tanda y básico, para que el payload no pierda la base.
describe('payload de plato completo', () => {
  it('periférico por tanda y básico sin cantidad', async () => {
    const out = await createDishTool(
      OWNER,
      {
        nombre: 'Guiso de prueba',
        admite_tandas: true,
        dias_nevera: 4,
        ingredientes: [
          { alimento: 'Pechuga de pollo', rol: 'main_protein' },
          { alimento: 'Arroz', rol: 'main_carb' },
          { alimento: 'Zanahoria', rol: 'peripheral', cantidad: 80, base: 'batch', cuenta_kcal: false },
          { alimento: 'AOVE', rol: 'staple' },
        ],
      },
      { load: load(catalog({ dishes: [] })) },
    )
    expect(out).toMatchObject({ hecho: true })
    const ingredients = rpc.mock.calls[0][1].ingredients
    expect(ingredients[2]).toMatchObject({ basis: 'batch', amount: 80, counts_kcal: false })
    expect(ingredients[3]).toMatchObject({ role: 'staple', amount: null, basis: null })
  })
})
