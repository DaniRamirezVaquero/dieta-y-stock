import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchMissingShopping,
  missingDetail,
  missingFragment,
  missingListPath,
  parseMissingShopping,
  type MissingItem,
} from './missingShopping'

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: mocks.rpc } }))

const item = (name: string, extra: Partial<MissingItem> = {}): MissingItem => ({
  name,
  meal: 'lunch',
  mode: 'weighed',
  haveGrams: 0,
  needGrams: 500,
  ...extra,
})

describe('missingShopping', () => {
  beforeEach(() => mocks.rpc.mockReset())

  it('pide al servidor el mismo cálculo que la notificación, de quien mira o de la casa', async () => {
    mocks.rpc.mockResolvedValue({
      data: {
        today: [],
        tomorrow: [{ type: 'missing', name: 'Pechuga', meal: 'lunch', mode: 'weighed', have_grams: 300, need_grams: 500 }],
      },
      error: null,
    })

    const result = await fetchMissingShopping('h1', '2026-11-13', 'u1')

    expect(mocks.rpc).toHaveBeenCalledWith('missing_shopping', { hid: 'h1', on_date: '2026-11-13', person: 'u1' })
    expect(result.data).toEqual({ today: [], tomorrow: [item('Pechuga', { haveGrams: 300 })] })
  })

  it('en «Casa» pasa person null y un fallo devuelve error sin datos', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'x' } })

    const result = await fetchMissingShopping('h1', '2026-11-13', null)

    expect(mocks.rpc).toHaveBeenCalledWith('missing_shopping', { hid: 'h1', on_date: '2026-11-13', person: null })
    expect(result.data).toBeNull()
    expect(result.error?.message).toBe('No se ha podido cargar lo que falta comprar.')
  })

  it('parsea a la defensiva: lo que no encaja se descarta', () => {
    expect(parseMissingShopping(null)).toEqual({ today: [], tomorrow: [] })
    expect(parseMissingShopping({ today: [{ name: 'Leche' }, 'x'], tomorrow: 'no' })).toEqual({
      today: [],
      tomorrow: [],
    })
    expect(
      parseMissingShopping({
        today: [{ name: 'Leche', meal: 'breakfast', mode: 'presence', have_grams: 0, need_grams: null }],
        tomorrow: [],
      }).today,
    ).toEqual([{ name: 'Leche', meal: 'breakfast', mode: 'presence', haveGrams: 0, needGrams: null }])
  })

  it('singular y plural, y sin pendientes no hay título', () => {
    expect(missingFragment(0, 'hoy')).toBeNull()
    expect(missingFragment(1, 'hoy')).toBe('falta 1 cosa para hoy')
    expect(missingFragment(3, 'mañana')).toBe('faltan 3 cosas para mañana')
  })

  it('el detalle usa las palabras de la notificación', () => {
    expect(missingDetail(item('Leche', { mode: 'presence', needGrams: null }))).toBe('no hay leche')
    expect(missingDetail(item('Huevos', { mode: 'by_pack', needGrams: null }))).toBe('no hay huevos')
    expect(missingDetail(item('Pechuga'))).toBe('no hay pechuga')
    expect(missingDetail(item('Pechuga', { haveGrams: 300 }))).toBe('falta pechuga (hay 300 g de 500 g)')
    expect(missingDetail(item('Pechuga', { haveGrams: 300, needGrams: null }))).toBe('falta pechuga')
  })

  it('la lista del aviso es la semana del día en que falta: domingo a lunes cambia de semana', () => {
    const tomorrow = { today: [], tomorrow: [item('Rosada')] }
    const today = { today: [item('Rosada')], tomorrow: [item('Filete')] }
    // Domingo 2026-12-27, solo falta mañana (lunes 28): semana siguiente.
    expect(missingListPath(tomorrow, '2026-12-27')).toBe('/compra?semana=2026-12-28&alcance=dieta')
    // Si también falta hoy, manda hoy: semana en curso.
    expect(missingListPath(today, '2026-12-27')).toBe('/compra?semana=2026-12-21&alcance=dieta')
    // Entre semana, hoy y mañana comparten lunes.
    expect(missingListPath(tomorrow, '2026-12-23')).toBe('/compra?semana=2026-12-21&alcance=dieta')
  })
})
