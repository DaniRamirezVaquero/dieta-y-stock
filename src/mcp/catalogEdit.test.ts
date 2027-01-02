import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Dish } from '@/lib/dishes'
import type { OwnOption } from '@/lib/ownOption'
import { FOODS } from '@/test/dayFixtures'
import { deleteDishTool, editDishTool, readDishTool, type DishState } from './tools/dishEdit'
import { deleteOwnOptionTool, editOwnOptionTool, readOwnOptionTool, type OwnOptionState } from './tools/ownOptionEdit'

const rpc = vi.fn()
vi.mock('./writeClient', () => ({ writeRpc: (...args: unknown[]) => rpc(...args) }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const OWNER = { userId: 'u1', householdId: 'h1' }
const NOW = new Date('2026-11-02T16:00:00')

const ingredient = (id: string, food: (typeof FOODS)[keyof typeof FOODS], role: Dish['ingredients'][number]['role'], extra = {}) => ({
  id, foodId: food.id, foodName: food.name, role, amount: null, unitId: null, unitName: null, unitGrams: null, basis: null,
  countsKcal: true, share: 100, minAmount: null, maxAmount: null, prep: null, ...extra,
})

const DISH = {
  id: 'd1', name: 'Pollo con arroz', batchFriendly: true, fridgeDays: 3, steps: ['Cocer.'],
  ingredients: [
    ingredient('i1', FOODS.pollo, 'main_protein', { minAmount: 100, maxAmount: 250 }),
    ingredient('i2', FOODS.arroz, 'main_carb'),
    ingredient('i3', FOODS.zanahoria, 'peripheral', { amount: 80, basis: 'serving', prep: 'en dados' }),
  ],
} as Dish

const dishState = (blockers: Partial<DishState['blockers']> = {}): DishState => ({
  name: DISH.name, version: 'v1', key: 'k1', lose: { servings: 2, stock_history: true },
  blockers: { diets: [], own_options: [], batches: [], ...blockers },
})

const dishDeps = (foods = Object.values(FOODS), state = dishState()) => ({
  load: async () => ({ dishes: [DISH], foods }),
  loadState: async () => state,
  resync: vi.fn(async () => true),
})

const item = (id: string, extra: object) => ({
  id, dishId: null, foodId: null, name: '', amount: null, unitId: null, unitName: null, unitGrams: null, ...extra,
})

const option = (meal: OwnOption['meal'], items: OwnOption['items'], extra: Partial<OwnOption> = {}): OwnOption => ({
  id: `o-${meal}`, meal, name: 'Tazón de prueba', description: 'Con fruta', items, createdAt: '', updatedAt: '', ...extra,
})

const BREAKFAST = option('breakfast', [
  item('a', { foodId: FOODS.arroz.id, name: FOODS.arroz.name, amount: 40 }),
  item('b', { foodId: FOODS.zanahoria.id, name: FOODS.zanahoria.name }),
])
const LUNCH = option('lunch', [item('c', { dishId: DISH.id, name: DISH.name })])

const ownState: OwnOptionState = {
  name: 'Tazón de prueba', version: 'v9', key: 'k9', lose: { diets: ['Dieta demo'], future_choices: 1 },
  blockers: { only_option_in: [] },
}

const ownDeps = (ownOptions = [BREAKFAST], state = ownState) => ({
  load: async () => ({ foods: Object.values(FOODS), dishes: [DISH], ownOptions }),
  loadState: async () => state,
  resync: vi.fn(async () => true),
})

beforeEach(() => {
  rpc.mockReset()
  rpc.mockResolvedValue({ data: { updated: true, deleted: true }, error: null })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

const sent = () => rpc.mock.calls[0][1] as Record<string, unknown>

describe('ver_plato', () => {
  it('da el plato con los nombres de crear_plato y lo que pasaría al borrarlo', async () => {
    const out = await readDishTool(OWNER, { plato: 'pollo' }, dishDeps(undefined, dishState({ diets: ['Dieta demo'] })))
    expect(out).toMatchObject({
      plato: {
        nombre: 'Pollo con arroz',
        ingredientes: [
          { rol: 'proteina_principal', porcentaje: 100, minimo_racion_g: 100 },
          { rol: 'hidrato_principal' },
          { rol: 'periferico', cantidad: 80, base: 'por_racion', nota_corte: 'en dados' },
        ],
      },
      si_se_borra: {
        se_pierde: ['2 raciones guardadas, con su historial'],
        bloqueado_por: ['Dietas: Dieta demo'],
        clave: 'k1',
      },
    })
    expect(JSON.stringify(out)).not.toContain('v1')
  })
})

describe('editar_plato', () => {
  it('manda el plato entero sin tocar lo no recibido y con la versión leída', async () => {
    const out = await editDishTool(OWNER, { plato: 'pollo', dias_nevera: 2 }, NOW, dishDeps())
    expect(out.hecho).toBe(true)
    expect(sent()).toMatchObject({
      did: 'd1',
      expected_version: 'v1',
      dish: { id: 'd1', name: 'Pollo con arroz', fridge_days: 2, batch_friendly: true, steps: ['Cocer.'] },
      ingredients: [
        { food_id: FOODS.pollo.id, min_amount: 100, max_amount: 250 },
        { food_id: FOODS.arroz.id },
        { food_id: FOODS.zanahoria.id, amount: 80, basis: 'serving', prep: 'en dados' },
      ],
    })
  })

  it('cambia un ingrediente conservando su sitio y sus otros campos', async () => {
    await editDishTool(OWNER, { plato: 'pollo', ingredientes_cambiar: [{ alimento: 'zanahoria', cantidad: 120 }] }, NOW, dishDeps())
    expect((sent().ingredients as object[])[2]).toMatchObject({ food_id: FOODS.zanahoria.id, amount: 120, basis: 'serving', prep: 'en dados' })
  })

  it('no reinterpreta la cantidad al cambiar de unidad o de alimento', async () => {
    for (const change of [{ alimento: 'zanahoria', unidad: 'ud' }, { alimento: 'zanahoria', otro_alimento: 'pan' }]) {
      const out = await editDishTool(OWNER, { plato: 'pollo', ingredientes_cambiar: [change] }, NOW, dishDeps())
      expect(out).toMatchObject({ hecho: false, motivo: expect.stringContaining('Di la cantidad') })
    }
    expect(rpc).not.toHaveBeenCalled()
  })

  it('una principal que pasa a periférico cuenta sus kcal', async () => {
    const dish = { ...DISH, ingredients: DISH.ingredients.map((row) => (row.id === 'i2' ? { ...row, countsKcal: false } : row)) }
    await editDishTool(OWNER, { plato: 'pollo', ingredientes_cambiar: [{ alimento: 'arroz', rol: 'peripheral', cantidad: 50, base: 'serving' }] }, NOW, {
      ...dishDeps(), load: async () => ({ dishes: [dish], foods: Object.values(FOODS) }),
    })
    expect((sent().ingredients as object[])[1]).toMatchObject({ role: 'peripheral', counts_kcal: true, amount: 50 })
  })

  it('sin cambio real no escribe', async () => {
    const out = await editDishTool(OWNER, { plato: 'pollo', dias_nevera: 3 }, NOW, dishDeps())
    expect(out).toMatchObject({ hecho: false, motivo: expect.stringContaining('No hay ningún cambio') })
    expect(rpc).not.toHaveBeenCalled()
  })

  it.each([
    ['cantidad fija en una principal', { ingredientes_cambiar: [{ alimento: 'arroz', cantidad: 50 }] }],
    ['ingrediente que no está', { ingredientes_quitar: ['leche'] }],
    ['campo con valor y vaciado', { ingredientes_cambiar: [{ alimento: 'zanahoria', nota_corte: 'x', quitar: ['nota_corte' as const] }] }],
    ['periférico sin cantidad', { ingredientes_cambiar: [{ alimento: 'zanahoria', quitar: ['cantidad' as const] }] }],
  ])('no escribe con %s', async (_case, change) => {
    const out = await editDishTool(OWNER, { plato: 'pollo', ...change }, NOW, dishDeps())
    expect(out.hecho).toBe(false)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('avisa si el plato cambió entre medias', async () => {
    rpc.mockResolvedValue({ data: { updated: false, changed: true }, error: null })
    const out = await editDishTool(OWNER, { plato: 'pollo', dias_nevera: 2 }, NOW, dishDeps())
    expect(out).toMatchObject({ hecho: false, motivo: expect.stringContaining('ha cambiado') })
  })
})

describe('borrar_plato', () => {
  it('borra con la clave enseñada', async () => {
    const out = await deleteDishTool(OWNER, { plato: 'pollo', clave: 'k1' }, NOW, dishDeps())
    expect(out.hecho).toBe(true)
    expect(sent()).toMatchObject({ did: 'd1', state_key: 'k1' })
  })

  it('si el estado cambió devuelve el nuevo, sin la versión interna', async () => {
    rpc.mockResolvedValue({ data: { deleted: false, changed: true, state: dishState() }, error: null })
    const out = await deleteDishTool(OWNER, { plato: 'pollo', clave: 'vieja' }, NOW, dishDeps())
    expect(out).toMatchObject({ hecho: false, detalle: { si_se_borra: { clave: 'k1' } } })
    expect(JSON.stringify(out)).not.toContain('v1')
  })
})

describe('opciones propias', () => {
  it('ver_opcion_propia pide la comida si el nombre está en varias', async () => {
    const out = await readOwnOptionTool(OWNER, { opcion: 'Tazón de prueba' }, ownDeps([BREAKFAST, LUNCH]))
    expect(out).toMatchObject({ motivo: expect.stringContaining('varias comidas') })
  })

  it('ver_opcion_propia da elementos, pérdidas y clave', async () => {
    const out = await readOwnOptionTool(OWNER, { opcion: 'tazón' }, ownDeps())
    expect(out).toMatchObject({
      opcion_propia: { nombre: 'Tazón de prueba', comida: 'Desayuno', descripcion: 'Con fruta' },
      si_se_borra: { se_pierde: ['Deja de salir en: Dieta demo', '1 elecciones de días futuros que la usan'], clave: 'k9' },
    })
  })

  it('cambiar un elemento conserva los demás y la descripción', async () => {
    const out = await editOwnOptionTool(OWNER, { opcion: 'tazón', elementos_cambiar: [{ alimento: 'arroz', cantidad: 60 }] }, NOW, ownDeps())
    expect(out.hecho).toBe(true)
    expect(sent()).toMatchObject({
      oid: 'o-breakfast',
      expected_version: 'v9',
      name: 'Tazón de prueba',
      description: 'Con fruta',
      light_dinner: null,
      items: [
        { food_id: FOODS.arroz.id, amount: 60 },
        { food_id: FOODS.zanahoria.id, amount: null },
      ],
    })
  })

  it('renombrar no tropieza con una cantidad en gramos con decimales', async () => {
    const own = option('breakfast', [item('a', { foodId: FOODS.arroz.id, name: FOODS.arroz.name, amount: 12.5 })])
    const out = await editOwnOptionTool(OWNER, { opcion: 'tazón', nombre_nuevo: 'Otro tazón' }, NOW, ownDeps([own]))
    expect(out.hecho).toBe(true)
    expect(sent()).toMatchObject({ items: [{ amount: 12.5 }] })
  })

  it('en el almuerzo no deja añadir alimentos sueltos ni quedarse sin principales', async () => {
    const loose = await editOwnOptionTool(OWNER, { opcion: 'tazón', elementos_anadir: [{ alimento: 'zanahoria', cantidad: 50 }] }, NOW, ownDeps([LUNCH]))
    expect(loose).toMatchObject({ hecho: false, motivo: expect.stringContaining('sueltos') })
    const empty = await editOwnOptionTool(OWNER, { opcion: 'tazón', elementos_quitar: [{ plato: 'pollo' }] }, NOW, ownDeps([LUNCH]))
    expect(empty.hecho).toBe(false)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('la marca de cena ligera solo va en cenas y sin cambios no escribe', async () => {
    const mark = await editOwnOptionTool(OWNER, { opcion: 'tazón', sirve_cena_ligera: true }, NOW, ownDeps())
    expect(mark).toMatchObject({ hecho: false, motivo: expect.stringContaining('cena') })
    const same = await editOwnOptionTool(OWNER, { opcion: 'tazón', descripcion: 'Con fruta' }, NOW, ownDeps())
    expect(same).toMatchObject({ hecho: false, motivo: expect.stringContaining('No hay ningún cambio') })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('borrar bloqueada explica por qué', async () => {
    const blocked = { ...ownState, blockers: { only_option_in: ['Dieta demo'] } }
    rpc.mockResolvedValue({ data: { deleted: false, blocked: true, state: blocked }, error: null })
    const out = await deleteOwnOptionTool(OWNER, { opcion: 'tazón', clave: 'k9' }, NOW, ownDeps())
    expect(out).toMatchObject({ hecho: false, motivo: expect.stringContaining('única opción') })
  })
})

it('las lecturas no sacan identificadores, versiones ni la casa (valores centinela)', async () => {
  const dish = { ...DISH, id: 'SECRETO-plato', ingredients: DISH.ingredients.map((row) => ({ ...row, id: 'SECRETO-fila' })) }
  const own = { ...BREAKFAST, id: 'SECRETO-opcion', items: BREAKFAST.items.map((row) => ({ ...row, id: 'SECRETO-elemento' })) }
  const owner = { userId: 'SECRETO-persona', householdId: 'SECRETO-casa' }
  const outputs = [
    await readDishTool(owner, { plato: 'pollo' }, {
      ...dishDeps(), load: async () => ({ dishes: [dish], foods: Object.values(FOODS) }),
      loadState: async () => ({ ...dishState(), version: 'SECRETO-version' }),
    }),
    await readOwnOptionTool(owner, { opcion: 'tazón' }, ownDeps([own], { ...ownState, version: 'SECRETO-version' })),
  ]
  expect(JSON.stringify(outputs)).not.toContain('SECRETO')
})
