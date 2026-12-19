import { createMcpHandler, McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod'
import type { StorageLocation, StoreKind } from '@/lib/catalogLabels'
import { isValidISODate, mondayOf, todayISO } from '@/lib/dates'
import { fetchMyMembership } from '@/lib/household'
import { MIN_TOKEN_LENGTH, tokenFrom, userIdForToken, type TokenOwner } from './auth'
import { madridNow } from './clock'
import { dataOf, NO_DATA, type Owner } from './shared'
import { readDay } from './tools/day'
import { readDiet } from './tools/diet'
import { readMeasurements, readProfile } from './tools/person'
import { RANGE_MAX_DAYS, readConfirmations, readPlan } from './tools/range'
import { readShopping } from './tools/shopping'
import { readStock } from './tools/stock'

// Una entrada por persona con acceso: su token decide de quién son los datos personales.
export type McpConfig = { users: ReadonlyArray<TokenOwner> }

const MEASUREMENTS_DEFAULT = 30
const MEASUREMENTS_MAX = 365
const RANGE_DEFAULT_DAYS = 7
const MAX_BODY_BYTES = 64 * 1024
const PLACES: Record<'despensa' | 'nevera' | 'congelador', StorageLocation> = {
  despensa: 'pantry',
  nevera: 'fridge',
  congelador: 'freezer',
}

const STORES: Record<'fruteria' | 'carniceria' | 'mercadona' | 'otra', StoreKind> = {
  fruteria: 'greengrocer',
  carniceria: 'butcher',
  mercadona: 'mercadona',
  otra: 'other',
}

const INSTRUCTIONS =
  'Datos reales de la app «Gestión Dieta y Stock» del dueño de este conector: su perfil, objetivo, medidas y comidas, ' +
  'y el menú y la despensa de su casa. Solo lectura: desde aquí no se puede cambiar nada. Las cantidades del plan son ' +
  'por ración del dueño, en gramos y en crudo salvo que se diga otra cosa; para cocinar para toda la casa, cada comida de ' +
  'plan_del_dia trae «cocina_de_la_casa» con los gramos totales y por persona. No hay medidas ni macros de otras personas ' +
  'de la casa.'

const date = (what: string) =>
  z.string().refine(isValidISODate, 'Fecha no válida: usa AAAA-MM-DD').optional().describe(`${what} (AAAA-MM-DD)`)
const days = z.number().int().min(1).max(RANGE_MAX_DAYS).default(RANGE_DEFAULT_DAYS).describe('Cuántos días')

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }

async function ownerOf(userId: string): Promise<Owner> {
  const membership = dataOf(await fetchMyMembership(userId))
  if (!membership) throw new Error('MCP_USER_ID no pertenece a ninguna casa')
  return { userId, householdId: membership.householdId }
}

type Moment = { now: Date; today: string }
type Read = (owner: Owner, moment: Moment) => Promise<unknown>

function reader(userId: string) {
  return async (tool: string, read: Read) => {
    try {
      const now = madridNow()
      const data = await read(await ownerOf(userId), { now, today: todayISO(now) })
      return { content: [{ type: 'text' as const, text: JSON.stringify(data) }] }
    } catch (error) {
      console.error('mcp', { tool, reason: error instanceof Error ? error.message : 'unknown' })
      return { content: [{ type: 'text' as const, text: NO_DATA }], isError: true }
    }
  }
}

function registerPersonTools(server: McpServer, answer: ReturnType<typeof reader>) {
  server.registerTool(
    'mi_perfil',
    {
      title: 'Mi perfil y objetivo',
      description: 'Perfil, objetivo corporal, kcal y macros diarios con cómo se calculan, y la última medida.',
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    () => answer('mi_perfil', (owner, { now, today }) => readProfile(owner, today, now)),
  )
  server.registerTool(
    'mis_medidas',
    {
      title: 'Mis medidas',
      description: 'Histórico de peso y composición corporal, de la medida más reciente a la más antigua.',
      inputSchema: z.object({
        desde: date('Solo desde este día'),
        limite: z.number().int().min(1).max(MEASUREMENTS_MAX).default(MEASUREMENTS_DEFAULT),
      }),
      annotations: READ_ONLY,
    },
    ({ desde, limite }) => answer('mis_medidas', (owner) => readMeasurements(owner, limite, desde)),
  )
  server.registerTool(
    'mis_confirmaciones',
    {
      title: 'Comidas confirmadas',
      description:
        'Lo que he registrado en cada comida (según el plan, con cambios, fuera, saltada…) y sus macros. Por defecto, los últimos 7 días.',
      inputSchema: z.object({ hasta: date('Último día; por defecto, hoy'), dias: days }),
      annotations: READ_ONLY,
    },
    ({ hasta, dias }) =>
      answer('mis_confirmaciones', (owner, { now, today }) => readConfirmations(owner, hasta ?? today, dias, now)),
  )
}

function registerPlanTools(server: McpServer, answer: ReturnType<typeof reader>) {
  server.registerTool(
    'plan_del_dia',
    {
      title: 'Plan y macros de un día',
      description:
        'Lo que me toca comer un día, con gramos y macros por comida, lo registrado, lo comido y la previsión frente al objetivo; y, por comida, los gramos de cocina de toda la casa (cocina_de_la_casa). Sin fecha, hoy.',
      inputSchema: z.object({ fecha: date('Día; por defecto, hoy') }),
      annotations: READ_ONLY,
    },
    ({ fecha }) => answer('plan_del_dia', (owner, { now, today }) => readDay(owner, fecha ?? today, now)),
  )
  server.registerTool(
    'plan_de_varios_dias',
    {
      title: 'Plan de varios días',
      description:
        'El menú de la casa día a día, mis cambios y mis macros por comida. Por defecto, esta semana de lunes a domingo. Para los gramos, usa plan_del_dia.',
      inputSchema: z.object({ desde: date('Primer día; por defecto, el lunes de esta semana'), dias: days }),
      annotations: READ_ONLY,
    },
    ({ desde, dias }) =>
      answer('plan_de_varios_dias', (owner, { now, today }) => readPlan(owner, desde ?? mondayOf(today), dias, now)),
  )
}

function registerHouseTools(server: McpServer, answer: ReturnType<typeof reader>) {
  server.registerTool(
    'dieta_vigente',
    {
      title: 'Dieta vigente',
      description: 'La dieta pautada en vigor: opciones de cada comida en una semana de la rotación, y las próximas dietas.',
      inputSchema: z.object({
        semana: z.number().int().min(1).max(4).optional().describe('Semana de la rotación; por defecto, la actual'),
      }),
      annotations: READ_ONLY,
    },
    ({ semana }) => answer('dieta_vigente', (owner, { today }) => readDiet(owner, today, semana)),
  )
  server.registerTool(
    'stock_de_casa',
    {
      title: 'Stock de casa',
      description:
        'Lo que hay en casa: alimentos con cantidad y envases, platos preparados y lo que se lleva a ojo (hay o no hay).',
      inputSchema: z.object({
        buscar: z.string().max(80).optional().describe('Parte del nombre, p. ej. «pollo»'),
        sitio: z.enum(['despensa', 'nevera', 'congelador']).optional(),
      }),
      annotations: READ_ONLY,
    },
    ({ buscar, sitio }) =>
      answer('stock_de_casa', (owner, { today }) =>
        readStock(owner, { search: buscar, location: sitio && PLACES[sitio] }, today),
      ),
  )
  server.registerTool(
    'lista_de_la_compra',
    {
      title: 'Lista de la compra',
      description:
        'La lista de la compra de la casa, la misma que la pantalla «Compra» (toda la dieta, con margen), por tienda: qué falta, cuánto comprar redondeado al formato de compra, lo ya comprado y para qué comidas es. Con solo_pendientes, solo lo que falta.',
      inputSchema: z.object({
        tienda: z.enum(['fruteria', 'carniceria', 'mercadona', 'otra']).optional().describe('Solo esta tienda'),
        solo_pendientes: z.boolean().default(false).describe('Solo lo que aún no se ha comprado'),
      }),
      annotations: READ_ONLY,
    },
    ({ tienda, solo_pendientes }) =>
      answer('lista_de_la_compra', (owner, { today }) =>
        readShopping(owner, { store: tienda && STORES[tienda], onlyPending: solo_pendientes }, today),
      ),
  )
}

export function createServer(userId: string): McpServer {
  const server = new McpServer({ name: 'dieta-y-stock', version: '1.0.0' }, { instructions: INSTRUCTIONS })
  const answer = reader(userId)
  registerPersonTools(server, answer)
  registerPlanTools(server, answer)
  registerHouseTools(server, answer)
  return server
}

const refuse = (status: number, error: string, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ error }), { status, headers: { 'Content-Type': 'application/json', ...headers } })

// Claude y Muse hablan con la misma dirección: Streamable HTTP sin sesión y el token en una cabecera.
// Cada persona tiene su token y ve solo sus datos personales; el menú y el stock de la casa son comunes.
export function createHandler({ users }: McpConfig): (request: Request) => Promise<Response> {
  const configured = users.filter((user) => user.token.length >= MIN_TOKEN_LENGTH && user.userId !== '')
  const handlers = new Map<string, ReturnType<typeof createMcpHandler>>()
  return async (request) => {
    if (configured.length === 0) {
      console.error('mcp', { step: 'config' })
      return refuse(503, 'not_configured')
    }
    const userId = await userIdForToken(tokenFrom(request.headers), configured)
    if (userId === null) {
      return refuse(401, 'invalid_token', { 'WWW-Authenticate': 'Bearer' })
    }
    let mcp = handlers.get(userId)
    if (!mcp) {
      mcp = createMcpHandler(() => createServer(userId), { maxRequestBodySize: MAX_BODY_BYTES })
      handlers.set(userId, mcp)
    }
    return mcp.fetch(request)
  }
}
