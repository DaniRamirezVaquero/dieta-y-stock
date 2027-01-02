import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { failure, success } from '@/lib/result'
import { fetchMyMembership } from '@/lib/household'
import { DAY, DANIEL_PROFILE, dayData, LAURA_PROFILE, measurement } from '@/test/dayData'
import { standardDiet } from '@/test/dayFixtures'
import { createHandler } from './server'

vi.mock('@/lib/supabase', () => {
  // Lo que leen las pocas consultas sin función de `src/lib` mockeada (ticket): nada.
  const query: Record<string, unknown> = { then: (done: (value: unknown) => void) => done({ data: [], error: null }) }
  for (const method of ['select', 'eq', 'in', 'order']) query[method] = () => query
  return { supabase: { rpc: async () => ({ data: [], error: null }), from: () => query } }
})
vi.mock('@/lib/targetPeriods', async (original) => ({
  ...(await original<object>()),
  fetchTargetPeriods: async () => ({ data: [], error: null }),
}))
vi.mock('@/lib/household', async () => {
  const { DANIEL, LAURA } = await import('@/test/dayData')
  return { fetchMyMembership: vi.fn(), fetchShoppingMargin: async () => success(5), fetchMembers: async () => success([DANIEL, LAURA]) }
})
vi.mock('@/lib/today', () => ({ fetchDayData: async () => success(dayData()) }))
vi.mock('@/lib/mealRangeLoad', () => ({ loadRange: async () => success({ views: [], confirmations: [] }) }))
vi.mock('@/lib/shoppingWeek', async () => {
  const { listRange } = await import('@/lib/shoppingRange')
  const { buildDayView } = await import('@/lib/dayView')
  return {
    loadShoppingStatic: async (_household: string, monday: string, today: string) => {
      const data = dayData()
      const range = listRange(data.diets, monday, today, 'diet')
      const views = range.dates.map((date) => ({ date, view: buildDayView(data, date) }))
      return success({ monday, scope: 'diet', range, data, views })
    },
    loadShoppingStock: async () => success({ stock: [], purchases: [], presence: new Map(), extras: [], skips: [] }),
  }
})
vi.mock('@/lib/plan', async (original) => ({
  ...(await original<object>()),
  fetchManualAway: async () => success([]),
  fetchPlanRange: async () => success({ choices: [], personChoices: [], away: [], batches: [] }),
  fetchAwayRules: async () => success([]),
  fetchPlanRecords: async () => success({ choices: [], personChoices: [], away: [], batches: [] }),
}))
vi.mock('@/lib/mealLogs', async (original) => ({ ...(await original<object>()), fetchMealConfirmations: async () => success([]) }))
vi.mock('@/lib/foodExclusionsData', async (original) => ({ ...(await original<object>()), fetchFoodExclusions: async () => success([]) }))
vi.mock('@/lib/stock', () => ({ fetchStock: async () => success([]) }))
vi.mock('@/lib/foodPresence', async (original) => ({ ...(await original<object>()), fetchFoodPresence: async () => success(new Map()) }))
vi.mock('@/lib/foods', async (original) => ({ ...(await original<object>()), fetchFoods: async () => success([]) }))
vi.mock('@/lib/dishes', async (original) => ({ ...(await original<object>()), fetchDishes: async () => success([]) }))
vi.mock('@/lib/ownOption', async (original) => ({ ...(await original<object>()), fetchOwnOptions: async () => success([]) }))
vi.mock('@/lib/activity', async (original) => ({ ...(await original<object>()), fetchDailyActivity: async () => success([]) }))
vi.mock('@/lib/diets', async (original) => ({
  ...(await original<object>()),
  fetchDiets: async () => success([standardDiet()]),
  fetchDiet: async () => success(standardDiet()),
}))
vi.mock('@/lib/profiles', async (original) => {
  const real = await original<typeof import('@/lib/profiles')>()
  const { DEFAULT_MEAL_TIMES } = await import('@/lib/mealSchedule')
  return {
    ...real,
    fetchMealTimes: async () => success(DEFAULT_MEAL_TIMES),
    fetchDayCutoff: vi.fn(async () => success('04:00')),
    fetchProfiles: async () => success([LAURA_PROFILE, DANIEL_PROFILE]),
    fetchMeasurements: async () => success([measurement('u1', 83, 22)]),
  }
})

const TOKEN = 't'.repeat(43)
const TOKEN_2 = 'n'.repeat(43)
const TOOLS = [
  'buscar_mercadona',
  'dieta_vigente',
  'lista_de_la_compra',
  'mi_perfil',
  'mis_confirmaciones',
  'mis_medidas',
  'organizacion_del_plan',
  'plan_de_varios_dias',
  'plan_del_dia',
  'previsualizar_comida',
  'previsualizar_igual_para_todos',
  'previsualizar_no_lo_como',
  'previsualizar_sustitucion',
  'propuesta_aligerar',
  'revisar_ticket',
  'stock_de_casa',
  'ver_alimento',
  'ver_opcion_propia',
  'ver_plato',
]
const WRITE_TOKEN = 'w'.repeat(43)
const handler = createHandler({
  users: [{ token: TOKEN, userId: 'u1' }, { token: TOKEN_2, userId: 'u2' }],
  writers: [{ token: WRITE_TOKEN, userId: 'u1' }],
})

const request = (body: object, headers: Record<string, string> = { Authorization: `Bearer ${TOKEN}` }) =>
  new Request('https://x.supabase.co/functions/v1/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers },
    body: JSON.stringify(body),
  })

type Reply = { result?: Record<string, unknown>; error?: { message: string } }

// La respuesta puede venir como JSON o como un evento SSE: los clientes admiten las dos.
async function rpc(method: string, params: object = {}, token: string = TOKEN): Promise<Reply> {
  const response = await handler(request({ jsonrpc: '2.0', id: 1, method, params }, { Authorization: `Bearer ${token}` }))
  const text = await response.text()
  return JSON.parse(/^data: (.+)$/m.exec(text)?.[1] ?? text) as Reply
}

const callTool = async (name: string, args: object = {}, token: string = TOKEN) => {
  const { result } = await rpc('tools/call', { name, arguments: args }, token)
  return result as { content: [{ text: string }]; isError?: boolean }
}

describe('servidor MCP', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(fetchMyMembership).mockImplementation(async (userId: string) =>
      success({ householdId: 'h1', householdName: 'Casa', role: 'admin', displayName: userId === 'u2' ? 'Laura' : 'Daniel' }),
    )
  })
  afterEach(() => vi.restoreAllMocks())

  it('sin token o con otro responde 401 y no lee nada', async () => {
    const wrong: Array<Record<string, string>> = [{}, { Authorization: 'Bearer otro' }]
    for (const headers of wrong) {
      const response = await handler(request({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, headers))
      expect(response.status).toBe(401)
      expect(response.headers.get('WWW-Authenticate')).toBe('Bearer')
    }
    expect(fetchMyMembership).not.toHaveBeenCalled()
  })

  it('el token en la dirección no vale', async () => {
    const response = await handler(new Request(`https://x.supabase.co/functions/v1/mcp?token=${TOKEN}`, { method: 'POST' }))
    expect(response.status).toBe(401)
  })

  it('sin configurar no atiende a nadie', async () => {
    const response = await createHandler({ users: [{ token: '', userId: 'u1' }] })(request({}, { Authorization: 'Bearer ' }))
    expect(response.status).toBe(503)
  })

  it('negocia la conexión y acepta también x-api-key', async () => {
    const init = { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } }
    const response = await handler(request({ jsonrpc: '2.0', id: 1, method: 'initialize', params: init }, { 'x-api-key': TOKEN }))
    expect(response.status).toBe(200)
    expect(await response.text()).toContain('"protocolVersion":"2025-06-18"')
  })

  it('ofrece solo herramientas de lectura', async () => {
    const { result } = await rpc('tools/list')
    const tools = result?.tools as Array<{ name: string; annotations: { readOnlyHint: boolean } }>
    expect(tools.map((tool) => tool.name).sort()).toEqual(TOOLS)
    expect(tools.every((tool) => tool.annotations.readOnlyHint)).toBe(true)
  })

  it('las herramientas de escritura solo salen con el token de escritura y exigen confirmación', async () => {
    const names = async (token: string) =>
      ((await rpc('tools/list', {}, token)).result?.tools as Array<{ name: string }> | undefined ?? []).map((tool) => tool.name)
    expect(await names(TOKEN)).not.toContain('marcar_comprado')
    expect(await names(TOKEN)).not.toContain('anadir_comida_puntual')
    expect(await names(TOKEN)).not.toContain('confirmar_comida')
    expect(await names(TOKEN)).not.toContain('batido_del_dia')
    expect(await names(TOKEN)).not.toContain('aligerar_dia')
    expect(await names(WRITE_TOKEN)).toContain('batido_del_dia')
    expect(await names(WRITE_TOKEN)).toContain('aligerar_dia')
    expect(await names(TOKEN)).not.toContain('corregir_comida')
    expect(await names(WRITE_TOKEN)).toEqual(expect.arrayContaining(TOOLS.concat(['marcar_comprado', 'desmarcar_comprado', 'anadir_extra_compra', 'anadir_comida_puntual', 'guardar_comida_puntual', 'comida_puntual', 'confirmar_comida', 'corregir_comida', 'deshacer_confirmacion', 'importar_dieta', 'cambiar_comida', 'anadir_stock', 'quitar_stock', 'mover_stock', 'guardar_plato_preparado', 'corregir_envase', 'producto_de_casa', 'ajustar_compra', 'margen_compra', 'sustituir_en_dieta', 'importar_ticket', 'crear_alimento', 'crear_plato', 'crear_opcion_propia', 'asignar_opcion_propia', 'traer_comida', 'editar_alimento', 'borrar_alimento', 'editar_plato', 'borrar_plato', 'editar_opcion_propia', 'borrar_opcion_propia', 'marcar_fuera', 'quitar_fuera', 'regla_fuera', 'tanda', 'cambiar_semana_rotacion', 'elecciones_semana', 'no_lo_como'])))
    const unconfirmed = await rpc('tools/call', { name: 'marcar_comprado', arguments: { alimento: 'pollo' } }, WRITE_TOKEN)
    expect(JSON.stringify(unconfirmed)).toMatch(/confirmado|invalid/i)
    const readOnly = await rpc('tools/call', { name: 'marcar_comprado', arguments: { alimento: 'pollo', confirmado: true } }, TOKEN)
    expect(JSON.stringify(readOnly)).toMatch(/not found|desconocid|unknown|Tool/i)
    const meal = {
      titulo: 'Cerveza',
      texto: 'Una cerveza',
      personas: [{ quien: 'yo', kcal: 150, proteina_g: 1, hidratos_g: 12, grasa_g: 0 }],
    }
    const mealUnconfirmed = await rpc('tools/call', { name: 'anadir_comida_puntual', arguments: meal }, WRITE_TOKEN)
    expect(JSON.stringify(mealUnconfirmed)).toMatch(/confirmado|invalid/i)
    const mealReadOnly = await rpc('tools/call', { name: 'anadir_comida_puntual', arguments: { ...meal, confirmado: true } }, TOKEN)
    expect(JSON.stringify(mealReadOnly)).toMatch(/not found|desconocid|unknown|Tool/i)
    const confirm = { comida: 'cena', estado: 'saltada', personas: [{ quien: 'yo' }] }
    const confirmUnconfirmed = await rpc('tools/call', { name: 'confirmar_comida', arguments: confirm }, WRITE_TOKEN)
    expect(JSON.stringify(confirmUnconfirmed)).toMatch(/confirmado|invalid/i)
    const confirmReadOnly = await rpc('tools/call', { name: 'confirmar_comida', arguments: { ...confirm, confirmado: true } }, TOKEN)
    expect(JSON.stringify(confirmReadOnly)).toMatch(/not found|desconocid|unknown|Tool/i)
    const confirmBadMacros = await rpc(
      'tools/call',
      { name: 'confirmar_comida', arguments: { comida: 'cena', estado: 'comida', personas: [{ quien: 'yo', kcal: 900 }], confirmado: true } },
      WRITE_TOKEN,
    )
    expect(JSON.stringify(confirmBadMacros)).toMatch(/fuera|invalid/i)
    const fixUnconfirmed = await rpc('tools/call', { name: 'corregir_comida', arguments: confirm }, WRITE_TOKEN)
    expect(JSON.stringify(fixUnconfirmed)).toMatch(/confirmado|invalid/i)
    const fixReadOnly = await rpc('tools/call', { name: 'corregir_comida', arguments: { ...confirm, confirmado: true } }, TOKEN)
    expect(JSON.stringify(fixReadOnly)).toMatch(/not found|desconocid|unknown|Tool/i)
    const planStock = {
      editar_alimento: { alimento: 'Arroz', sitio: 'nevera' },
      borrar_alimento: { alimento: 'Arroz', clave: 'abc' },
      editar_plato: { plato: 'Arroz con pollo', dias_nevera: 2 },
      borrar_plato: { plato: 'Arroz con pollo', clave: 'abc' },
      editar_opcion_propia: { opcion: 'Tostada', nombre_nuevo: 'Tostada con tomate' },
      borrar_opcion_propia: { opcion: 'Tostada', clave: 'abc' },
      crear_alimento: {
        nombre: 'Hamburguesa de espinacas', categoria: 'proteina', kcal: 150, proteina_g: 12, hidratos_g: 8,
        grasa_g: 7, tienda: 'mercadona', sitio: 'nevera', basico_despensa: false, conservacion: 'semanal',
        como_se_gasta: 'por_unidades', unidad_racion: { nombre: 'Hamburguesa', gramos: 100 },
      },
      crear_plato: {
        nombre: 'Plato de prueba', admite_tandas: false, dias_nevera: 3,
        ingredientes: [{ alimento: 'Pechuga de pollo', rol: 'proteina_principal' }],
      },
      crear_opcion_propia: { nombre: 'Opción de prueba', comida: 'almuerzo', elementos: [{ plato: 'Plato de prueba' }] },
      asignar_opcion_propia: { comida: 'almuerzo', opcion: 'Opción de prueba' },
      cambiar_comida: { comida: 'cena', opcion: 'Otra' },
      traer_comida: { comida: 'cena', desde: '2026-11-02' },
      marcar_fuera: { comidas: ['cena'] },
      quitar_fuera: { comidas: ['cena'] },
      regla_fuera: { accion: 'crear', comida: 'cena', dias: [1] },
      tanda: { accion: 'preparar', plato: 'Lentejas' },
      cambiar_semana_rotacion: { semana: 2 },
      elecciones_semana: { accion: 'copiar' },
      no_lo_como: { accion: 'guardar', alimento: 'Arroz' },
      anadir_stock: { alimento: 'Arroz', gramos: 100 },
      quitar_stock: { alimento: 'Arroz', gramos: 100 },
      mover_stock: { nombre: 'Arroz', a: 'nevera' },
      guardar_plato_preparado: { plato: 'Lentejas', raciones: 2 },
      corregir_envase: { alimento: 'Arroz', cantidad: 100 },
      producto_de_casa: { accion: 'borrar', nombre: 'Papel' },
      ajustar_compra: { accion: 'esta_vez_no', alimento: 'Arroz' },
      margen_compra: { porcentaje: 5 },
      sustituir_en_dieta: { de: 'Arroz', por: 'Pasta', dieta: '00000000-0000-4000-8000-000000000001' },
      importar_ticket: { codigo: '0000-000-000001', fecha: '2026-11-02', lineas: [{ descripcion: 'ARROZ', ignorar: true }] },
      deshacer_confirmacion: { comida: 'cena' },
      comida_puntual: { id: '00000000-0000-4000-8000-000000000001', accion: 'borrar' },
      guardar_comida_puntual: { fecha: '2026-11-03', hora: '10:00' },
    }
    for (const [name, args] of Object.entries(planStock)) {
      const unconfirmed = await rpc('tools/call', { name, arguments: args }, WRITE_TOKEN)
      expect(JSON.stringify(unconfirmed)).toMatch(/confirmado|invalid/i)
      const readOnly = await rpc('tools/call', { name, arguments: { ...args, confirmado: true } }, TOKEN)
      expect(JSON.stringify(readOnly)).toMatch(/not found|desconocid|unknown|Tool/i)
    }
  })

  const SAMPLE_ARGS: Record<string, Record<string, unknown>> = {
    buscar_mercadona: { texto: 'hamburguesa' },
    ver_alimento: { alimento: 'pollo' },
    previsualizar_sustitucion: { de: 'Arroz', por: 'Pasta' },
    revisar_ticket: { codigo: '0000-000-000001', fecha: '2026-11-02', lineas: [{ descripcion: 'ARROZ' }] },
    ver_plato: { plato: 'pollo' },
    ver_opcion_propia: { opcion: 'tostada' },
    previsualizar_comida: { comida: 'cena', estado: 'saltada', personas: [{ quien: 'yo' }] },
    previsualizar_igual_para_todos: { comida: 'cena' },
    previsualizar_no_lo_como: { alimento: 'pollo' },
  }
  it.each(TOOLS)('%s responde con datos', async (name) => {
    const result = await callTool(name, SAMPLE_ARGS[name] ?? {})
    expect(result.isError).toBeFalsy()
    expect(JSON.parse(result.content[0].text)).toBeTypeOf('object')
  })

  it('buscar_mercadona acepta ámbito de casa y rechaza uno inválido', async () => {
    const house = await callTool('buscar_mercadona', { texto: 'toallitas bebé', ambito: 'household' })
    expect(house.isError).toBeFalsy()
    const bad = await rpc('tools/call', { name: 'buscar_mercadona', arguments: { texto: 'toallitas', ambito: 'casa' } })
    expect(JSON.stringify(bad)).toMatch(/ambito|invalid/i)
  })

  it('pide el día indicado y rechaza una fecha imposible', async () => {
    expect(JSON.parse((await callTool('plan_del_dia', { fecha: DAY })).content[0].text).fecha).toBe(DAY)
    const bad = await rpc('tools/call', { name: 'plan_del_dia', arguments: { fecha: '2026-02-30' } })
    expect(JSON.stringify(bad)).toContain('Fecha no válida')
  })

  it('el token de la segunda persona ve sus datos y no los de la primera', async () => {
    const profile = JSON.parse((await callTool('mi_perfil', {}, TOKEN_2)).content[0].text)
    expect(profile.perfil.sexo).toBe('Mujer')
    expect(profile.ultima_medida).toBeNull()
    const mine = JSON.parse((await callTool('mi_perfil')).content[0].text)
    expect(mine.perfil.sexo).toBe('Hombre')
    expect(mine.ultima_medida.peso_kg).toBe(83)
    // Las medidas del fixture son de u1: con el token de u2 no sale ninguna.
    const measures = JSON.parse((await callTool('mis_medidas', {}, TOKEN_2)).content[0].text)
    expect(JSON.stringify(measures)).not.toContain('83')
  })

  it('de madrugada, «hoy» sin fecha es todavía el día anterior', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // 01:00 en Madrid del 21-11.
    vi.setSystemTime(new Date('2026-11-21T00:00:00Z'))
    const dayOf = async (args: object = {}) => JSON.parse((await callTool('plan_del_dia', args)).content[0].text).fecha
    expect(await dayOf()).toBe('2026-11-20')
    expect(await dayOf({ fecha: '2026-11-21' })).toBe('2026-11-21')
    vi.setSystemTime(new Date('2026-11-21T03:00:00Z'))
    expect(await dayOf()).toBe('2026-11-21')
    vi.useRealTimers()
  })

  it('un fallo de la base no enseña el motivo', async () => {
    vi.mocked(fetchMyMembership).mockResolvedValue(failure('relation secreta'))
    const result = await callTool('mi_perfil')
    expect(result.isError).toBe(true)
    expect(result.content[0].text).not.toContain('secreta')
  })
})
