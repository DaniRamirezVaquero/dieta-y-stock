import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DayData } from '@/lib/today'
import type { StockItem } from '@/lib/stock'
import { DAY, dayData } from '@/test/dayData'
import { confirmMealWrite } from './tools/confirmMealWrite'
import { addDays, isoWeekday } from '@/lib/dates'
import { bringMealWrite, changeMeal } from './tools/planWrite'
import { addPreparedDish, addStockByHand, fixStock, moveStockByHand, removeStockByHand, type StockWriteData } from './tools/stockWrite'

const rpc = vi.fn()
vi.mock('./writeClient', () => ({ writeRpc: (...args: unknown[]) => rpc(...args) }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const OWNER = { userId: 'u1', householdId: 'h1' }
const NOW = new Date(`${DAY}T16:00:00`)

beforeEach(() => {
  rpc.mockReset()
  rpc.mockResolvedValue({ data: 0, error: null })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

const load = (data: DayData = withTwoDinners()) => async () => ({ data, error: null })
// La dieta de prueba trae una opción por comida: se le añade una segunda cena.
function withTwoDinners(extra: Partial<DayData> = {}): DayData {
  const data = dayData(extra)
  const diet = data.dietsById.get(data.diets[0].id)!
  const slots = diet.slots.map((slot) =>
    slot.meal === 'dinner' ? { ...slot, options: [...slot.options, { ...slot.options[0], id: 'otra-cena', name: 'Tortilla' }] } : slot,
  )
  return { ...data, dietsById: new Map([[diet.id, { ...diet, slots }]]) }
}

describe('cambiar una comida del plan por el MCP', () => {
  const slot = { meal: 'dinner' as const }
  const other = { id: 'otra-cena', name: 'Tortilla' }

  it('por defecto cambia solo lo mío', async () => {
    const out = await changeMeal(OWNER, { comida: slot.meal, opcion: other.name, para: 'yo' }, NOW, load())
    expect(out).toMatchObject({ hecho: true, detalle: { ahora: other.name, para: 'solo yo' } })
    expect(rpc).toHaveBeenCalledWith('mcp_set_plan_choice', expect.objectContaining({ for_house: false, option_id: other.id, on_date: DAY }))
  })

  it('«casa» cambia la de todos', async () => {
    await changeMeal(OWNER, { comida: slot.meal, opcion: other.name, para: 'casa' }, NOW, load())
    expect(rpc).toHaveBeenCalledWith('mcp_set_plan_choice', expect.objectContaining({ for_house: true }))
  })

  // Mismo fallo que en asignar_opcion_propia: mi elección personal coincide con la de la casa y cambio
  // la de la casa; mi fila personal sigue en la antigua y tiene que avisar.
  it('avisa si mi elección personal era la misma que la de la casa y cambio la de la casa', async () => {
    const base = withTwoDinners()
    const house = [...base.dietsById.values()][0].slots.find((item) => item.meal === 'dinner')!.options[0]
    const sameAsHouse = withTwoDinners({
      plan: {
        choices: [],
        personChoices: [{ date: DAY, meal: 'dinner', userId: 'u1', optionId: house.id }],
        away: [],
        batches: [],
      },
    })
    const out = await changeMeal(OWNER, { comida: slot.meal, opcion: other.name, para: 'casa' }, NOW, load(sameAsHouse))
    expect(out).toMatchObject({
      hecho: true,
      detalle: { ahora: other.name, aviso: expect.stringContaining(house.name) },
    })
    // Sin elección personal no hay aviso, y «ya es» para la casa avisa si la mía es otra.
    const plain = await changeMeal(OWNER, { comida: slot.meal, opcion: other.name, para: 'casa' }, NOW, load())
    expect((plain.detalle as { aviso?: string }).aviso).toBeUndefined()
    const alreadyHouse = withTwoDinners({
      plan: {
        choices: [{ date: DAY, meal: 'dinner', optionId: other.id }],
        personChoices: [{ date: DAY, meal: 'dinner', userId: 'u1', optionId: house.id }],
        away: [],
        batches: [],
      },
    })
    const already = await changeMeal(OWNER, { comida: slot.meal, opcion: other.name, para: 'casa' }, NOW, load(alreadyHouse))
    expect(already).toMatchObject({ hecho: false, motivo: expect.stringContaining(house.name) })
  })

  it('una opción que no existe devuelve las que hay sin tocar nada', async () => {
    const out = await changeMeal(OWNER, { comida: slot.meal, opcion: 'paella imposible', para: 'yo' }, NOW, load())
    expect(out).toMatchObject({ hecho: false, motivo: expect.stringContaining(other.name) })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('fechas pasadas o lejanas y comidas ya confirmadas no se cambian', async () => {
    const input = { comida: slot.meal, opcion: other.name, para: 'yo' as const }
    expect(await changeMeal(OWNER, { ...input, fecha: '2026-11-02' }, NOW, load())).toMatchObject({ hecho: false })
    expect(await changeMeal(OWNER, { ...input, fecha: '2027-03-01' }, NOW, load())).toMatchObject({ hecho: false })
    const confirmed = withTwoDinners({
      confirmations: [
        { date: DAY, meal: slot.meal, missing: [], logs: [{ userId: 'u1', status: 'skipped', awaySize: null, macros: null }] },
      ],
    })
    expect(await changeMeal(OWNER, input, NOW, load(confirmed))).toMatchObject({ hecho: false, motivo: expect.stringContaining('confirmada') })
    expect(rpc).not.toHaveBeenCalled()
  })
})

const stockData = (stock: StockItem[] = []): StockWriteData => {
  const data = dayData()
  return { foods: data.foods, dishes: data.dishes, stock }
}
const FOOD = dayData().foods.find((food) => food.stockMode === 'weighed')!
const item = (location: StockItem['location'], quantity = 500): StockItem => ({
  id: `i-${location}`, foodId: FOOD.id, dishId: null, location, openedOn: null, listWeek: null, createdAt: '', quantity,
})

describe('stock a mano por el MCP', () => {
  it('añade en el sitio habitual del alimento y exige gramos', async () => {
    expect(await addStockByHand(OWNER, { alimento: FOOD.name }, async () => stockData())).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
    expect(await addStockByHand(OWNER, { alimento: FOOD.name, gramos: 300 }, async () => stockData())).toMatchObject({ hecho: true })
    expect(rpc).toHaveBeenCalledWith('mcp_add_stock', { person: 'u1', hid: 'h1', food: FOOD.id, grams: 300, loc: FOOD.location })
  })

  it('no vacía nada si faltan los gramos y no se ha dicho «todo»', async () => {
    const stock = async () => stockData([item('fridge')])
    expect(await removeStockByHand(OWNER, { alimento: FOOD.name, motivo: 'gastado' }, stock)).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
    rpc.mockResolvedValue({ data: 500, error: null })
    expect(await removeStockByHand(OWNER, { alimento: FOOD.name, todo: true, motivo: 'tirado' }, stock)).toMatchObject({
      hecho: true,
      detalle: { gramos_quitados: 500 },
    })
    expect(rpc).toHaveBeenCalledWith('mcp_remove_stock', expect.objectContaining({ grams: null, reason: 'discard', loc: null }))
  })

  it('mueve desde el único sitio donde está y pregunta si está en dos', async () => {
    rpc.mockResolvedValue({ data: 200, error: null })
    const one = async () => stockData([item('fridge')])
    expect(await moveStockByHand(OWNER, { nombre: FOOD.name, a: 'freezer', gramos: 200 }, one)).toMatchObject({ hecho: true })
    expect(rpc).toHaveBeenCalledWith('mcp_move_stock', expect.objectContaining({ from_location: 'fridge', to_location: 'freezer', grams: 200 }))
    rpc.mockClear()
    const two = async () => stockData([item('fridge'), item('pantry')])
    expect(await moveStockByHand(OWNER, { nombre: FOOD.name, a: 'freezer' }, two)).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('un fallo de la base no enseña el motivo interno', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'relation secreta' } })
    const out = await addStockByHand(OWNER, { alimento: FOOD.name, gramos: 1 }, async () => stockData())
    expect(JSON.stringify(out)).not.toContain('secreta')
  })
})

describe('confirmar con otros gramos por el MCP', () => {
  const deps = {
    loadDay: load(),
    loadBatch: async () => ({ data: { meals: [], away: [] }, error: null }),
  }
  const confirm = (ajustes?: Array<{ quien: 'yo' | 'otra'; alimento: string; gramos: number }>) =>
    confirmMealWrite(OWNER, { comida: 'lunch', estado: 'comida', personas: [{ quien: 'yo' }], ajustes }, NOW, deps)

  it('cambia lo que sale del stock y los macros, y queda como ajustada', async () => {
    await confirm()
    const plain = rpc.mock.calls[0][1]
    const main = plain.lines[0]
    const name = dayData().foods.find((food) => food.id === main.food_id)!.name
    rpc.mockClear()
    const out = await confirm([{ quien: 'yo', alimento: name, gramos: main.quantity + 50 }])
    expect(out).toMatchObject({ hecho: true })
    const args = rpc.mock.calls[0][1]
    expect(args.people[0]).toMatchObject({ adjusted: true })
    expect(args.people[0].kcal).toBeGreaterThan(plain.people[0].kcal)
    expect(args.lines.find((line: { food_id: string }) => line.food_id === main.food_id).quantity).toBe(main.quantity + 50)
  })

  it('un alimento que no está en esa comida no toca nada', async () => {
    expect(await confirm([{ quien: 'yo', alimento: 'caviar', gramos: 10 }])).toMatchObject({
      hecho: false,
      motivo: expect.stringContaining('Se pueden cambiar'),
    })
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('traer la comida de otro día por el MCP (#453)', () => {
  const week = (extra: Partial<DayData> = {}) => {
    const data = withTwoDinners(extra)
    const diet = data.dietsById.get(data.diets[0].id)!
    const base = diet.slots.find((item) => item.meal === 'dinner')!
    // El día anterior tiene su propio bloque de cena con otro plato.
    const other = { ...base, id: 'cena-de-ayer', week: 1 as const, weekday: isoWeekday(addDays(DAY, -1)), options: [{ ...base.options[0], id: 'ayer', name: 'Salmón' }] }
    return { ...data, dietsById: new Map([[diet.id, { ...diet, slots: [...diet.slots, { ...other, allOptions: other.options }] }]]) }
  }
  const yesterday = addDays(DAY, -1)
  const input = { comida: 'dinner' as const, desde: yesterday, para: 'yo' as const }

  it('trae la cena de ayer solo para mí', async () => {
    const out = await bringMealWrite(OWNER, input, NOW, load(week()))
    expect(out).toMatchObject({ hecho: true, detalle: { ahora: 'Salmón', desde: yesterday, para: 'solo yo' } })
    expect(rpc).toHaveBeenCalledWith('mcp_bring_meal', expect.objectContaining({ for_house: false, picked: 'ayer', source_date: yesterday, on_date: DAY }))
  })

  it('deshacer sin nada traído no escribe; con algo traído quita lo traído', async () => {
    expect(await bringMealWrite(OWNER, { ...input, para: 'casa', deshacer: true }, NOW, load(week()))).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
    const brought = week({ plan: { choices: [{ date: DAY, meal: 'dinner', optionId: 'ayer', fromDate: yesterday }], personChoices: [], away: [], batches: [] } })
    expect(await bringMealWrite(OWNER, { ...input, para: 'casa', deshacer: true }, NOW, load(brought))).toMatchObject({ hecho: true })
    expect(rpc).toHaveBeenCalledWith('mcp_bring_meal', expect.objectContaining({ picked: null, source_date: null, for_house: true }))
  })

  it('ni fuera de la semana ni a un día pasado', async () => {
    expect(await bringMealWrite(OWNER, { ...input, desde: addDays(DAY, -14) }, NOW, load(week()))).toMatchObject({ hecho: false })
    expect(await bringMealWrite(OWNER, { ...input, fecha: yesterday, desde: DAY }, NOW, load(week()))).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('plato preparado y envases por el MCP (#475)', () => {
  const DISH = { id: 'd-1', name: 'Lentejas estofadas', batchFriendly: true, fridgeDays: 3, steps: [], ingredients: [] }
  const cooked = (id: string, quantity = 2, location: StockItem['location'] = 'fridge'): StockItem => ({
    id, foodId: null, dishId: DISH.id, location, openedOn: null, listWeek: null, createdAt: '', quantity,
  })
  const withDish = (stock: StockItem[] = []) => async () => ({ ...stockData(stock), dishes: [DISH] })
  const PACK_FOOD = { ...FOOD, id: 'f-brick', name: 'Caldo de brick', opens: true }
  const withPack = (stock: StockItem[]) => async () => ({ foods: [PACK_FOOD], dishes: [DISH], stock })
  const brick = (id: string, extra: Partial<StockItem> = {}): StockItem => ({
    ...item('fridge', 1000), id, foodId: PACK_FOOD.id, ...extra,
  })

  it('guarda raciones en la nevera por defecto y dice antes y después', async () => {
    const out = await addPreparedDish(OWNER, { plato: 'lentejas', raciones: 3 }, withDish([cooked('c1', 1)]))
    expect(out).toMatchObject({ hecho: true, detalle: { raciones_en_casa_antes: 1, raciones_en_casa_ahora: 4, sitio: 'Nevera' } })
    expect(rpc).toHaveBeenCalledWith('mcp_add_prepared', { person: 'u1', hid: 'h1', dish: DISH.id, servings: 3, loc: 'fridge' })
  })

  it('un plato que no existe no se escribe', async () => {
    expect(await addPreparedDish(OWNER, { plato: 'paella', raciones: 1 }, withDish())).toMatchObject({
      hecho: false,
      motivo: expect.stringContaining('crear_plato'),
    })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('quita raciones, o todas, y no acepta gramos en un plato', async () => {
    const stock = withDish([cooked('c1', 2), cooked('c2', 2, 'freezer')])
    rpc.mockResolvedValue({ data: 1, error: null })
    expect(await removeStockByHand(OWNER, { alimento: 'lentejas', raciones: 1, motivo: 'tirado' }, stock)).toMatchObject({
      hecho: true,
      detalle: { raciones_antes: 4, raciones_ahora: 3 },
    })
    expect(rpc).toHaveBeenCalledWith('mcp_remove_dish_stock', expect.objectContaining({ servings: 1, reason: 'discard' }))
    rpc.mockResolvedValue({ data: 4, error: null })
    await removeStockByHand(OWNER, { alimento: 'lentejas', todo: true, motivo: 'gastado' }, stock)
    expect(rpc).toHaveBeenLastCalledWith('mcp_remove_dish_stock', expect.objectContaining({ servings: null, reason: 'consume' }))
    rpc.mockClear()
    expect(await removeStockByHand(OWNER, { alimento: 'estofadas', gramos: 100, motivo: 'gastado' }, stock)).toMatchObject({
      hecho: false,
      motivo: expect.stringContaining('raciones'),
    })
    expect(await removeStockByHand(OWNER, { alimento: 'lentejas', motivo: 'gastado' }, stock)).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('con dos envases pide cuál; con el id corrige cantidad, abre y pone los días', async () => {
    const stock = withPack([brick('e1'), brick('e2')])
    const ask = await fixStock(OWNER, { alimento: 'brick', cantidad: 500 }, DAY, stock)
    expect(ask).toMatchObject({ hecho: false, detalle: { envases: [{ envase: 'e1' }, { envase: 'e2' }] } })
    expect(rpc).not.toHaveBeenCalled()
    rpc.mockResolvedValue({ data: 'e3', error: null })
    const out = await fixStock(OWNER, { alimento: 'brick', envase: 'e2', cantidad: 500, abierto: true, dias_abierto: 2 }, DAY, stock)
    expect(rpc).toHaveBeenCalledWith('mcp_fix_stock', { person: 'u1', hid: 'h1', item: 'e2', quantity: 500, opened: true, days: 2 })
    expect(out).toMatchObject({
      hecho: true,
      detalle: { envase: 'e3', antes: { gramos: 1000 }, ahora: { separado_de: 'e2', abierto_desde: addDays(DAY, -2) } },
    })
  })

  it('rechaza días en un envase cerrado, cantidad 0 y abrir un plato', async () => {
    const one = withPack([brick('e1')])
    expect(await fixStock(OWNER, { alimento: 'brick', dias_abierto: 1 }, DAY, one)).toMatchObject({ hecho: false })
    expect(await fixStock(OWNER, { alimento: 'brick', cantidad: 0 }, DAY, one)).toMatchObject({ hecho: false })
    expect(await fixStock(OWNER, { alimento: 'lentejas', abierto: true }, DAY, withDish([cooked('c1')]))).toMatchObject({ hecho: false })
    expect(await fixStock(OWNER, { alimento: 'lentejas', cantidad: 1.5 }, DAY, withDish([cooked('c1')]))).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('volver al turno por el MCP', () => {
  it('sin elección guardada no escribe; con ella, la quita', async () => {
    const input = { comida: 'dinner' as const, para: 'casa' as const, volver_al_turno: true }
    expect(await changeMeal(OWNER, input, NOW, load())).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
    const chosen = withTwoDinners({
      plan: { choices: [{ date: DAY, meal: 'dinner', optionId: 'otra-cena' }], personChoices: [], away: [], batches: [] },
    })
    expect(await changeMeal(OWNER, input, NOW, load(chosen))).toMatchObject({ hecho: true })
    expect(rpc).toHaveBeenCalledWith('mcp_set_plan_choice', expect.objectContaining({ option_id: null, for_house: true }))
  })
})
