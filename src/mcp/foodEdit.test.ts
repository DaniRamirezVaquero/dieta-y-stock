import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Food } from '@/lib/foods'
import { FOODS, makeFood } from '@/test/dayFixtures'
import { deleteFoodTool, editFoodTool, readFoodTool, type FoodState } from './tools/foodEdit'

const rpc = vi.fn()
vi.mock('./writeClient', () => ({ writeRpc: (...args: unknown[]) => rpc(...args) }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const OWNER = { userId: 'u1', householdId: 'h1' }
const NOW = new Date('2026-11-02T16:00:00')

const YOGUR = makeFood('f-yogur', 'Yogur griego', 60, 4, 5, 3, {
  category: 'other',
  store: 'mercadona',
  location: 'pantry',
  units: [{ id: 'u-tarrina', name: 'tarrina', grams: 125 }],
  portionUnitId: 'u-tarrina',
  mainKind: 'dairy',
})

const state = (extra: Partial<FoodState['lose']> = {}, blockers: Partial<FoodState['blockers']> = {}): FoodState => ({
  name: 'Yogur griego',
  version: 'v1',
  key: 'k1',
  lose: {
    stock_packs: 0, stock_grams: 0, stock_history: false, shopping_extras: 0, meal_additions: 0,
    receipt_aliases: 0, own_exclusion: false, own_shake: false, other_settings: false, ...extra,
  },
  blockers: {
    dishes: [], diets: [], own_options: [], breakfast: [], own_extras: [], other_extras: false,
    own_substitute_for: [], other_substitute: false, ...blockers,
  },
})

const catalog = (foods: Food[] = [YOGUR, FOODS.pollo]): Food[] => foods
const deps = (data = catalog(), current = state()) => ({
  load: async () => data,
  loadState: async () => current,
  loadProduct: async () => null,
  resync: vi.fn(async () => true),
})

beforeEach(() => {
  rpc.mockReset()
  rpc.mockResolvedValue({ data: { updated: true, deleted: true }, error: null })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

const sent = () => rpc.mock.calls[0][1] as Record<string, unknown>

describe('ver_alimento', () => {
  it('da la ficha con los nombres de crear_alimento, las unidades con su id fuera y la clave de borrado', async () => {
    const out = await readFoodTool(OWNER, { alimento: 'yogur' }, deps())
    expect(out).toMatchObject({
      alimento: {
        nombre: 'Yogur griego', sitio: 'despensa', tienda: 'mercadona', como_se_gasta: 'se_pesa',
        tipo_principal: 'lacteo', unidad_racion: { nombre: 'tarrina', gramos: 125 },
      },
      si_se_borra: { se_pierde: [], bloqueado_por: [], clave: 'k1' },
    })
  })

  it('de la otra persona solo dice que es de alguien de la casa', async () => {
    const out = await readFoodTool(
      OWNER,
      { alimento: 'yogur' },
      deps(catalog(), state({ other_settings: true }, { other_extras: true, other_substitute: true })),
    )
    const text = JSON.stringify(out)
    expect(text).toContain('alguien de la casa')
    expect(text).not.toContain('batido')
    expect(text).not.toContain('no lo como')
  })

  it('con varios candidatos devuelve los posibles', async () => {
    const out = await readFoodTool(OWNER, { alimento: 'o' }, deps())
    expect(JSON.stringify(out)).toContain('ambiguo')
  })
})

describe('editar_alimento', () => {
  it('cambia el sitio habitual y al abrir sin pisar lo demás', async () => {
    const out = await editFoodTool(OWNER, { alimento: 'yogur', sitio: 'nevera', sitio_al_abrir: 'nevera' }, NOW, deps())
    expect(out.hecho).toBe(true)
    expect(sent()).toMatchObject({
      expected_version: 'v1',
      join_food: null,
      leave_group: false,
      food: {
        id: 'f-yogur', name: 'Yogur griego', default_location: 'fridge', opened_location: 'fridge',
        kcal_100g: 60, main_kind: 'dairy', portion_unit: 'tarrina', stock_mode: 'weighed',
      },
      units: [{ id: 'u-tarrina', name: 'tarrina', grams: 125 }],
    })
    expect(sent().food).not.toHaveProperty('mercadona_product_id')
  })

  it('devuelve antes y después solo de lo cambiado y vuelve a subir el plan', async () => {
    const saved = { ...YOGUR, location: 'fridge' as const }
    let loads = 0
    const with_ = deps()
    const out = await editFoodTool(OWNER, { alimento: 'yogur', sitio: 'nevera' }, NOW, {
      ...with_,
      load: async () => catalog([++loads > 2 ? saved : YOGUR]),
    })
    expect(out.detalle).toEqual({ alimento: 'Yogur griego', cambios: { sitio: { antes: 'despensa', despues: 'nevera' } } })
    expect(with_.resync).toHaveBeenCalledOnce()
  })

  it('renombra una unidad conservando su id y la ración', async () => {
    await editFoodTool(
      OWNER,
      { alimento: 'yogur', unidades: [{ accion: 'cambiar', nombre: 'tarrina', nombre_nuevo: 'vasito', gramos: 120 }] },
      NOW,
      deps(),
    )
    expect(sent()).toMatchObject({
      food: { portion_unit: 'vasito' },
      units: [{ id: 'u-tarrina', name: 'vasito', grams: 120 }],
    })
  })

  it('vacía con «quitar»', async () => {
    await editFoodTool(OWNER, { alimento: 'yogur', quitar: ['tipo_principal', 'unidad_racion'] }, NOW, deps())
    expect(sent()).toMatchObject({ food: { main_kind: '', portion_unit: null } })
  })

  it.each([
    ['valor y «quitar» a la vez', { tipo_principal: 'lacteo' as const, quitar: ['tipo_principal' as const] }, 'a la vez'],
    ['sin ningún cambio real', { sitio: 'despensa' as const }, 'No hay ningún cambio'],
    ['nombre que ya existe', { nombre_nuevo: 'pechuga de POLLO' }, 'no se cambia el nombre'],
    ['máximo de ración fuera de proteínas', { maximo_racion_g: 200 }, 'solo va en proteínas'],
    ['reposición sin ir por envases', { reposicion: { cuando_queden: 1, pedir: 2 } }, 'por envases'],
    ['macros que no caben', { proteina_g: 90, hidratos_g: 50 }, 'no pueden pasar de 100'],
    ['unidad que no existe', { unidades: [{ accion: 'quitar' as const, nombre: 'bote' }] }, 'No hay ninguna unidad'],
    ['otro peso para una unidad que ya existe', { unidad_compra: { nombre: 'tarrina', gramos: 500 } }, '«cambiar»'],
    ['«por unidades» sin unidad que se cuente', { como_se_gasta: 'por_unidades' as const }, 'que se cuente'],
    ['formato de Mercadona y paso a la vez', { paso_compra_g: 250, usar_formato_mercadona: true }, 'no va con'],
    ['producto que ya no está', { mercadona_producto_id: '999' }, 'ya no está publicado'],
  ])('%s: no escribe', async (_case, change, reason) => {
    const out = await editFoodTool(OWNER, { alimento: 'yogur', ...change }, NOW, deps())
    expect(out).toMatchObject({ hecho: false })
    expect(out.motivo).toContain(reason)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('si la ficha cambió entre medias lo dice y no vuelve a subir nada', async () => {
    rpc.mockResolvedValue({ data: { updated: false, changed: true }, error: null })
    const with_ = deps()
    const out = await editFoodTool(OWNER, { alimento: 'yogur', sitio: 'nevera' }, NOW, with_)
    expect(out.motivo).toContain('ha cambiado')
    expect(with_.resync).not.toHaveBeenCalled()
  })

  it('si releer falla después de guardar, no dice que no se guardó', async () => {
    let loads = 0
    const out = await editFoodTool(OWNER, { alimento: 'yogur', sitio: 'nevera' }, NOW, {
      ...deps(),
      load: async () => {
        if (++loads > 2) throw new Error('sin red')
        return catalog()
      },
    })
    expect(out).toEqual({ hecho: true, detalle: { alimento: 'Yogur griego' } })
  })

  it('une equivalentes sin reescribir la ficha', async () => {
    await editFoodTool(OWNER, { alimento: 'yogur', equivalente_unir: 'pollo' }, NOW, deps())
    expect(sent()).toMatchObject({ food: null, units: null, join_food: 'f-pollo' })
  })
})

describe('borrar_alimento', () => {
  it('borra con la clave enseñada', async () => {
    const out = await deleteFoodTool(OWNER, { alimento: 'yogur', clave: 'k1' }, NOW, deps())
    expect(out).toMatchObject({ hecho: true, detalle: { borrado: 'Yogur griego' } })
    expect(rpc).toHaveBeenCalledWith('mcp_delete_food', { person: 'u1', hid: 'h1', fid: 'f-yogur', state_key: 'k1' })
  })

  it('con la clave caducada no borra y devuelve el estado nuevo', async () => {
    rpc.mockResolvedValue({
      data: { deleted: false, changed: true, state: state({ stock_packs: 2, stock_grams: 250 }) },
      error: null,
    })
    const out = await deleteFoodTool(OWNER, { alimento: 'yogur', clave: 'vieja' }, NOW, deps())
    expect(out.motivo).toContain('no he borrado nada')
    expect(JSON.stringify(out.detalle)).toContain('2 envases (250 g)')
  })

  it('bloqueado: dice dónde se usa', async () => {
    rpc.mockResolvedValue({
      data: { deleted: false, blocked: true, state: state({}, { dishes: ['Bol de yogur'] }) },
      error: null,
    })
    const out = await deleteFoodTool(OWNER, { alimento: 'yogur', clave: 'k1' }, NOW, deps())
    expect(JSON.stringify(out.detalle)).toContain('Platos: Bol de yogur')
  })
})
