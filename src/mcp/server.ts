import { createMcpHandler, McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod'
import type { StorageLocation, StoreKind } from '@/lib/catalogLabels'
import type { MealType } from '@/lib/dietLabels'
import { dayClock, defaultDayCutoff, isValidISODate, mondayOf, todayISO } from '@/lib/dates'
import { fetchMyMembership } from '@/lib/household'
import { fetchDayCutoff } from '@/lib/profiles'
import { MIN_TOKEN_LENGTH, tokenFrom, userIdForToken, type TokenOwner } from './auth'
import { madridNow } from './clock'
import { dataOf, NO_DATA, type Owner } from './shared'
import { readDay } from './tools/day'
import { readDiet } from './tools/diet'
import { readMeasurements, readProfile } from './tools/person'
import { RANGE_MAX_DAYS, readConfirmations, readPlan } from './tools/range'
import { readShopping } from './tools/shopping'
import { registerPlanStockTools } from './planStockTools'
import { registerCatalogWriteTools, registerMercadonaSearchTool } from './catalogTools'
import { leaveDietDraft } from './tools/dietDraft'
import { addExtraMeal } from './tools/extraMealWrite'
import { confirmMealWrite, replaceMealWrite } from './tools/confirmMealWrite'
import { addExtra, buyRow, unbuyRow } from './tools/shoppingWrite'
import { readStock } from './tools/stock'

// Una entrada por persona con acceso: su token decide de quién son los datos personales.
// `writers`: los tokens de escritura (otro secreto por persona). Un token de lectura nunca escribe.
export type McpConfig = { users: ReadonlyArray<TokenOwner>; writers?: ReadonlyArray<TokenOwner> }

const MEASUREMENTS_DEFAULT = 30
const MEASUREMENTS_MAX = 365
const RANGE_DEFAULT_DAYS = 7
// Una dieta entera en JSON puede pasar de 80 KB (importar_dieta).
const MAX_BODY_BYTES = 512 * 1024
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
  'Datos reales de la app «Táper» del dueño de este conector: su perfil, objetivo, medidas y comidas, ' +
  'y el menú y la despensa de su casa. Con el token de lectura es solo lectura; con el de escritura también hay herramientas ' +
  'para marcar la compra, dejar una dieta como borrador, añadir una comida puntual estimada por ti, confirmar una comida ' +
  'del plan (comida, saltada o fuera, también con otros gramos), corregir una ya confirmada, cambiar una comida del plan ' +
  'por otra opción, añadir, quitar o mover stock, crear alimentos, platos y opciones propias y asignarlas al plan, y todas ' +
  'exigen que la persona lo confirme antes. Buscar en Mercadona es de lectura: enseña la foto del candidato antes de ' +
  'proponer vincularlo, y nunca inventes macros ni cantidades que no consten. Las cantidades del plan son ' +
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
// El «hoy» de las comidas: antes de la hora a la que empieza su día, el dueño del token sigue en el anterior.
async function mealDay(owner: Owner, now: Date): Promise<Moment> {
  const cutoff = (await fetchDayCutoff(owner.householdId, owner.userId)).data ?? defaultDayCutoff()
  const clock = dayClock(now, cutoff)
  return { now: clock, today: todayISO(clock) }
}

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
      answer('mis_confirmaciones', async (owner, moment) => {
        const day = await mealDay(owner, moment.now)
        return readConfirmations(owner, hasta ?? day.today, dias, day.now)
      }),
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
    ({ fecha }) =>
      answer('plan_del_dia', async (owner, moment) => {
        const day = await mealDay(owner, moment.now)
        return readDay(owner, fecha ?? day.today, day.now)
      }),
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
      answer('plan_de_varios_dias', async (owner, moment) => {
        const day = await mealDay(owner, moment.now)
        return readPlan(owner, desde ?? mondayOf(day.today), dias, day.now)
      }),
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

const MEALS: Record<'desayuno' | 'media_manana' | 'almuerzo' | 'merienda' | 'cena', MealType> = {
  desayuno: 'breakfast',
  media_manana: 'mid_morning',
  almuerzo: 'lunch',
  merienda: 'snack',
  cena: 'dinner',
}

const CONFIRMED = z
  .literal(true)
  .describe('Solo true si la persona ha confirmado en la conversación esta acción concreta; antes, propónsela y espera')
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }

function registerWriteTools(server: McpServer, answer: ReturnType<typeof reader>) {
  server.registerTool(
    'marcar_comprado',
    {
      title: 'Marcar comprado',
      description:
        'Marca como comprada una fila pendiente de la lista de la compra, como en la pantalla «Compra»: entra al stock con la cantidad redondeada, donde ya esté lo de casa o en su sitio habitual. Propón primero («marco comprada la pechuga, ¿vale?») y llama solo tras el sí.',
      inputSchema: z.object({ alimento: z.string().min(2).max(80), confirmado: CONFIRMED }),
      annotations: WRITE,
    },
    ({ alimento }) => answer('marcar_comprado', (owner, { today }) => buyRow(owner, alimento, today)),
  )
  server.registerTool(
    'desmarcar_comprado',
    {
      title: 'Desmarcar comprado',
      description:
        'Deshace la compra de una fila comprada. Si el envase ya se abrió o se gastó, no toca nada y lo dice. Propón primero y llama solo tras el sí.',
      inputSchema: z.object({ alimento: z.string().min(2).max(80), confirmado: CONFIRMED }),
      annotations: { ...WRITE, destructiveHint: true },
    },
    ({ alimento }) => answer('desmarcar_comprado', (owner, { today }) => unbuyRow(owner, alimento, today)),
  )
  server.registerTool(
    'anadir_extra_compra',
    {
      title: 'Añadir un extra a la compra',
      description:
        'Añade a la lista de esta semana un alimento que ya está en el catálogo (no crea alimentos nuevos: para eso está crear_alimento). Sin gramos, «a ojo». Propón primero y llama solo tras el sí.',
      inputSchema: z.object({
        alimento: z.string().min(2).max(80),
        gramos: z.number().positive().max(100000).optional().describe('Cantidad en gramos; sin ella, a ojo'),
        confirmado: CONFIRMED,
      }),
      annotations: WRITE,
    },
    ({ alimento, gramos }) =>
      answer('anadir_extra_compra', (owner, { today }) => addExtra(owner, alimento, gramos ?? null, today)),
  )
  server.registerTool(
    'anadir_comida_puntual',
    {
      title: 'Añadir una comida puntual estimada por ti',
      description:
        'Mete como comida puntual ya confirmada lo que la persona te dice que ha comido, con los macros estimados por ti mismo: no llames a Gemini ni a ninguna estimación externa, calcula tú las kcal y macros de cada persona en raciones típicas de España y crea un título corto. Por defecto es solo para el dueño del token («yo»); añade «otra» solo si la persona dice expresamente que también fue para la otra persona de la casa, con sus macros si difieren. Es solo estimación: no descuenta stock, sea fuera de casa o no. Sin fecha ni hora, hoy y ahora (Madrid); una fecha futura se rechaza porque es «he comido». Antes de llamar, propón título, texto, macros por persona, para quién y fecha/hora, y llama solo tras el sí.',
      inputSchema: z.object({
        titulo: z.string().trim().min(1).max(80).describe('Título corto creado por ti, p. ej. «Cerveza y tapa de ensaladilla»'),
        texto: z.string().trim().min(1).max(500).describe('Lo que comió, tal como te lo contó, para que quede escrito'),
        fecha: date('Día en que lo comió; por defecto, hoy'),
        hora: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora no válida: usa HH:MM')
          .optional()
          .describe('Hora en que lo comió (HH:MM, Madrid); por defecto, ahora'),
        fuera: z.boolean().default(false).describe('True si fue fuera de casa'),
        personas: z
          .array(
            z.object({
              quien: z.enum(['yo', 'otra']).describe('«yo» es el dueño del token; «otra», la otra persona de la casa'),
              kcal: z.number().positive().max(5000).describe('Kcal estimadas por ti para esa persona'),
              proteina_g: z.number().min(0).max(400).describe('Proteína estimada en gramos'),
              hidratos_g: z.number().min(0).max(700).describe('Hidratos estimados en gramos'),
              grasa_g: z.number().min(0).max(400).describe('Grasa estimada en gramos'),
            }),
          )
          .min(1)
          .max(2)
          .refine((people) => new Set(people.map((person) => person.quien)).size === people.length, {
            message: 'Cada persona puede ir una sola vez',
          })
          .describe('Una entrada por persona, con tus macros estimados; por defecto solo «yo»'),
        confirmado: CONFIRMED,
      }),
      annotations: WRITE,
    },
    ({ titulo, texto, fecha, hora, fuera, personas }) =>
      answer('anadir_comida_puntual', async (owner, { now }) => {
        const day = await mealDay(owner, now)
        // De madrugada y sin decir cuándo, es lo último del día anterior.
        const late = fecha === undefined && day.today !== todayISO(now)
        const when = { fecha: fecha ?? day.today, hora: hora ?? (late ? '23:59' : undefined) }
        return addExtraMeal(owner, { titulo, texto, ...when, fuera, personas }, now)
      }),
  )
  const mealSchema = z
  .object({
    comida: z
      .enum(['desayuno', 'media_manana', 'almuerzo', 'merienda', 'cena'])
      .describe('La comida del plan que se confirma'),
    fecha: date('Día de la comida; por defecto, hoy'),
    estado: z
      .enum(['comida', 'saltada', 'fuera'])
      .describe('«comida»: lo planificado; «saltada»: no se comió; «fuera»: se comió fuera de casa'),
    texto: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .optional()
      .describe('Solo con estado «fuera»: lo que comió, tal como te lo contó'),
    personas: z
      .array(
        z.object({
          quien: z.enum(['yo', 'otra']).describe('«yo» es el dueño del token; «otra», la otra persona de la casa'),
          kcal: z.number().positive().max(5000).optional().describe('Solo «fuera»: kcal estimadas por ti para esa persona'),
          proteina_g: z.number().min(0).max(400).optional().describe('Solo «fuera»: proteína estimada en gramos'),
          hidratos_g: z.number().min(0).max(700).optional().describe('Solo «fuera»: hidratos estimados en gramos'),
          grasa_g: z.number().min(0).max(400).optional().describe('Solo «fuera»: grasa estimada en gramos'),
        }),
      )
      .min(1)
      .max(2)
      .refine((people) => new Set(people.map((person) => person.quien)).size === people.length, {
        message: 'Cada persona puede ir una sola vez',
      })
      .describe('Una entrada por persona; por defecto solo «yo». Los macros solo con estado «fuera»'),
    ajustes: z
      .array(
        z.object({
          quien: z.enum(['yo', 'otra']),
          alimento: z.string().min(2).max(80),
          gramos: z.number().min(0).max(5000).describe('Lo que comió de verdad, en gramos; 0 = no lo tomó'),
        }),
      )
      .max(20)
      .optional()
      .describe('Solo con estado «comida»: lo que comió en otra cantidad que la del plan (los gramos del plan, en plan_del_dia)'),
    confirmado: CONFIRMED,
  })
  .refine(
    (value) =>
      value.estado === 'fuera'
        ? value.texto !== undefined &&
          value.personas.every(
            (person) =>
              person.kcal !== undefined &&
              person.proteina_g !== undefined &&
              person.hidratos_g !== undefined &&
              person.grasa_g !== undefined,
          )
        : value.texto === undefined &&
          value.personas.every(
            (person) =>
              person.kcal === undefined &&
              person.proteina_g === undefined &&
              person.hidratos_g === undefined &&
              person.grasa_g === undefined,
          ),
    { message: 'El texto y los macros solo van con estado «fuera», y ahí son obligatorios' },
  )
  .refine((value) => value.estado === 'comida' || !value.ajustes?.length, {
    message: 'Los ajustes de gramos solo van con estado «comida»',
  })
  server.registerTool(
    'confirmar_comida',
    {
      title: 'Confirmar una comida del plan',
      description:
        'Confirma una comida del plan como en la app: «comida» es que se comió lo planificado (si algo fue en otra cantidad, va en ajustes), con sus macros y su descuento de stock (incluida la olla o tanda si toca); «saltada» no apunta macros ni stock; «fuera» es que se comió fuera de casa, con el texto de lo que fue y los macros estimados por ti mismo (sin Gemini), sin descontar stock. Por defecto solo para el dueño del token («yo»); añade «otra» solo si la persona dice expresamente que también es para la otra persona de la casa. Sin fecha, hoy; no se confirman comidas futuras ni de hace más de 7 días, y una ya confirmada no se pisa: para cambiarla está corregir_comida. Antes de llamar, propón comida, fecha, estado y para quién (y texto y macros si fue fuera), y llama solo tras el sí.',
      inputSchema: mealSchema,
      annotations: WRITE,
    },
    ({ comida, fecha, estado, texto, personas, ajustes }) =>
      answer('confirmar_comida', async (owner, { now }) => {
        const day = await mealDay(owner, now)
        return confirmMealWrite(owner, { comida: MEALS[comida], fecha: fecha ?? day.today, estado, texto, personas, ajustes }, now)
      }),
  )
  server.registerTool(
    'corregir_comida',
    {
      title: 'Corregir una comida del plan ya confirmada',
      description:
        'Sustituye el registro de una comida del plan ya confirmada, también la autoconfirmada por la app según el plan cuando lo que fue es otra cosa: deshace lo anterior (devuelve su stock) y apunta lo nuevo todo o nada, igual que editarla en la app. Mismos estados que confirmar_comida: «comida» es lo planificado tal cual, con macros del plan y descuento de stock; «saltada» sin macros ni stock; «fuera» con el texto de lo que fue y los macros estimados por ti mismo (sin Gemini), sin descontar stock. Por defecto solo para el dueño del token («yo»); añade «otra» solo si la persona dice expresamente que también es para la otra persona de la casa. Sin fecha, hoy; no se corrigen comidas futuras ni de hace más de 7 días, y si no estaba confirmada no crea nada: para eso está confirmar_comida. Antes de llamar, propón comida, fecha, estado nuevo y para quién (y texto y macros si fue fuera), y llama solo tras el sí.',
      inputSchema: mealSchema,
      annotations: WRITE,
    },
    ({ comida, fecha, estado, texto, personas, ajustes }) =>
      answer('corregir_comida', async (owner, { now }) => {
        const day = await mealDay(owner, now)
        return replaceMealWrite(owner, { comida: MEALS[comida], fecha: fecha ?? day.today, estado, texto, personas, ajustes }, now)
      }),
  )
  server.registerTool(
    'importar_dieta',
    {
      title: 'Importar una dieta como borrador',
      description:
        'Deja el JSON de una dieta (mismo formato que el de «Importar dieta» en la app) como borrador de la casa. No guarda ninguna dieta: la persona lo abre en la app, resuelve lo nuevo y guarda ella. Si el JSON no pasa la validación devuelve los errores para que lo corrijas y reintentes, sin tocar nada. Usa los nombres exactos de alimentos y platos del catálogo. Propón primero («te dejo la dieta del día X como borrador, ¿vale?») y llama solo tras el sí.',
      inputSchema: z.object({
        json: z.string().min(2).max(200_000).describe('El JSON completo de la dieta, como texto'),
        confirmado: CONFIRMED,
      }),
      annotations: WRITE,
    },
    ({ json }) => answer('importar_dieta', (owner) => leaveDietDraft(owner, json)),
  )
}

export function createServer(userId: string, canWrite = false): McpServer {
  const server = new McpServer({ name: 'dieta-y-stock', version: '1.0.0' }, { instructions: INSTRUCTIONS })
  const answer = reader(userId)
  registerPersonTools(server, answer)
  registerPlanTools(server, answer)
  registerHouseTools(server, answer)
  registerMercadonaSearchTool(server, { answer })
  if (canWrite) {
    registerWriteTools(server, answer)
    registerPlanStockTools(server, { answer, mealDay, meals: MEALS, places: PLACES, confirmed: CONFIRMED, date })
    registerCatalogWriteTools(server, { answer, mealDay, meals: MEALS, confirmed: CONFIRMED, date })
  }
  return server
}

const refuse = (status: number, error: string, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ error }), { status, headers: { 'Content-Type': 'application/json', ...headers } })

// Claude y Muse hablan con la misma dirección: Streamable HTTP sin sesión y el token en una cabecera.
// Cada persona tiene su token y ve solo sus datos personales; el menú y el stock de la casa son comunes.
export function createHandler({ users, writers = [] }: McpConfig): (request: Request) => Promise<Response> {
  const configured = users.filter((user) => user.token.length >= MIN_TOKEN_LENGTH && user.userId !== '')
  const configuredWriters = writers.filter((user) => user.token.length >= MIN_TOKEN_LENGTH && user.userId !== '')
  const handlers = new Map<string, ReturnType<typeof createMcpHandler>>()
  return async (request) => {
    if (configured.length === 0) {
      console.error('mcp', { step: 'config' })
      return refuse(503, 'not_configured')
    }
    const given = tokenFrom(request.headers)
    // Se comprueban los dos juegos de tokens siempre, para que el tiempo no diga de cuál era.
    const [readerId, writerId] = await Promise.all([userIdForToken(given, configured), userIdForToken(given, configuredWriters)])
    const userId = writerId ?? readerId
    if (userId === null) {
      return refuse(401, 'invalid_token', { 'WWW-Authenticate': 'Bearer' })
    }
    const canWrite = writerId !== null
    const key = `${userId}:${canWrite}`
    let mcp = handlers.get(key)
    if (!mcp) {
      mcp = createMcpHandler(() => createServer(userId, canWrite), { maxRequestBodySize: MAX_BODY_BYTES })
      handlers.set(key, mcp)
    }
    return mcp.fetch(request)
  }
}
