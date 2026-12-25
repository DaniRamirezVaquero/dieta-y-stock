import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearDataCache, FRESH_MS, MAX_AGE_MS, onDataChanged, requireFreshData, watchWrites, withDataCache } from './dataCache'
import { recall, remember } from './screenMemory'

const URL_BASE = 'https://demo.supabase.co/rest/v1/'
const MINUTE = 60_000
const tokenOf = (sub: string) => `Bearer x.${btoa(JSON.stringify({ sub }))}.y`

describe('dataCache', () => {
  let answers: Record<string, unknown>
  const network = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const name = String(input).slice(URL_BASE.length).split('?')[0]
    return new Response(JSON.stringify(answers[name] ?? []), { status: 200, headers: { 'content-type': 'application/json' } })
  })
  const cached = withDataCache(network as unknown as typeof fetch)
  const read = async (path: string, sub = 'u1') =>
    (await cached(URL_BASE + path, { headers: { authorization: tokenOf(sub) } })).json() as Promise<unknown>
  const write = (path: string) => cached(URL_BASE + path, { method: 'POST', headers: { authorization: tokenOf('u1') } })
  const later = (ms: number) => vi.advanceTimersByTimeAsync(ms)

  beforeEach(() => {
    vi.useFakeTimers()
    network.mockClear()
    answers = { foods: ['pan'], stock_levels: [1], plan_choices: ['a'] }
  })
  afterEach(() => {
    clearDataCache()
    vi.useRealTimers()
  })

  it('dos lecturas iguales a la vez son una petición, y la siguiente no sale a la red', async () => {
    expect(await Promise.all([read('foods'), read('foods')])).toEqual([['pan'], ['pan']])
    await read('foods')
    expect(network).toHaveBeenCalledTimes(1)
  })

  it('pasado su plazo enseña lo guardado, lo actualiza por detrás y avisa una vez si ha cambiado', async () => {
    const changed = vi.fn()
    const stop = onDataChanged(changed)
    await Promise.all([read('stock_levels'), read('plan_choices')])
    answers = { stock_levels: [2], plan_choices: ['b'] }
    await later(FRESH_MS)
    expect(await Promise.all([read('stock_levels'), read('plan_choices')])).toEqual([[1], ['a']])
    await later(0)
    expect(changed).toHaveBeenCalledTimes(1)
    expect(await read('stock_levels')).toEqual([2])
    expect(network).toHaveBeenCalledTimes(4)
    stop()
  })

  it('si no ha cambiado nada no avisa', async () => {
    const changed = vi.fn()
    const stop = onDataChanged(changed)
    await read('stock_levels')
    await later(FRESH_MS)
    await read('stock_levels')
    await later(0)
    expect(network).toHaveBeenCalledTimes(2)
    expect(changed).not.toHaveBeenCalled()
    stop()
  })

  it('lo de hace demasiado no se enseña: espera a la red', async () => {
    await read('foods')
    answers.foods = ['arroz']
    await later(MAX_AGE_MS)
    expect(await read('foods')).toEqual(['arroz'])
  })

  it('guardar stock vuelve a pedir el stock pero no el catálogo', async () => {
    await Promise.all([read('foods'), read('stock_levels')])
    answers.stock_levels = [2]
    await write('rpc/add_stock')
    expect(await read('stock_levels')).toEqual([2])
    await read('foods')
    expect(network.mock.calls.filter(([url]) => String(url).endsWith('foods'))).toHaveLength(1)
  })

  it('una escritura desconocida lo invalida todo, y una sincronización, nada', async () => {
    await read('foods')
    await write('rpc/sync_meal_needs')
    await read('foods')
    expect(network).toHaveBeenCalledTimes(2)
    await write('rpc/algo_nuevo')
    await read('foods')
    expect(network).toHaveBeenCalledTimes(4)
  })

  it('una lectura que salió antes de guardar no se guarda ni se comparte', async () => {
    let answer: (value: Response) => void = () => {}
    network.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve }))
    const old = read('stock_levels')
    await write('rpc/add_stock')
    answers.stock_levels = [2]
    expect(await read('stock_levels')).toEqual([2])
    answer(new Response('[1]', { status: 200 }))
    expect(await old).toEqual([1])
    expect(await read('stock_levels')).toEqual([2])
  })

  it('también invalida si el guardado falla: puede haberse perdido solo la respuesta', async () => {
    await read('stock_levels')
    network.mockRejectedValueOnce(new TypeError('red'))
    await expect(write('rpc/add_stock')).rejects.toThrow('red')
    await read('stock_levels')
    expect(network).toHaveBeenCalledTimes(3)
  })

  it('un error no se guarda, y si falla la actualización se queda lo que había', async () => {
    network.mockResolvedValueOnce(new Response('{}', { status: 500 }))
    await read('foods')
    expect(await read('foods')).toEqual(['pan'])
    await later(6 * MINUTE)
    network.mockRejectedValueOnce(new TypeError('red'))
    expect(await read('foods')).toEqual(['pan'])
    await later(0)
    expect(await read('foods')).toEqual(['pan'])
  })

  it('nunca enseña a una persona lo que leyó otra, ni guarda nada sin sesión', async () => {
    await read('foods', 'u1')
    answers.foods = ['de u2']
    expect(await read('foods', 'u2')).toEqual(['de u2'])
    await cached(`${URL_BASE}foods`, { headers: { authorization: 'Bearer anon' } })
    await cached(`${URL_BASE}foods`, { headers: { authorization: 'Bearer anon' } })
    expect(network).toHaveBeenCalledTimes(4)
  })

  it('lo que no está en la lista va siempre a la red', async () => {
    await read('diet_import_chunks')
    await read('diet_import_chunks')
    expect(network).toHaveBeenCalledTimes(2)
  })

  it('requireFreshData espera a la red, salvo lo recién leído', async () => {
    await read('foods')
    requireFreshData()
    await read('foods')
    expect(network).toHaveBeenCalledTimes(1)
    answers.foods = ['arroz']
    await later(FRESH_MS)
    requireFreshData()
    expect(await read('foods')).toEqual(['arroz'])
  })

  it('al volver a la app avisa si lo guardado ya no es de ahora', async () => {
    const changed = vi.fn()
    const stop = onDataChanged(changed)
    await read('foods')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(changed).not.toHaveBeenCalled()
    await later(FRESH_MS)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(changed).toHaveBeenCalledTimes(1)
    stop()
  })

  it('guardar olvida lo que enseñaban las pantallas y lo que se estaba cargando', async () => {
    const before = watchWrites()
    remember('stock', 'visto', before.isCurrent)
    expect(recall('stock')).toBe('visto')
    await write('rpc/add_stock')
    expect(recall('stock')).toBeNull()
    remember('stock', 'de antes', before.isCurrent)
    expect(recall('stock')).toBeNull()
  })
})
