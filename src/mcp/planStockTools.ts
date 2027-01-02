import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod'
import type { MealType } from '@/lib/dietLabels'
import type { StorageLocation } from '@/lib/catalogLabels'
import type { Owner } from './shared'
import { todayISO } from '@/lib/dates'
import { sameForAll } from './tools/sameForAll'
import { withResync } from './tools/planResync'
import { bringMealWrite, changeMeal } from './tools/planWrite'
import { addPreparedDish, addStockByHand, fixStock, moveStockByHand, removeStockByHand } from './tools/stockWrite'

// Las herramientas de escritura de plan y stock (issue 69). Como las demás: solo con el token de escritura, con
// `confirmado: true` y auditadas en `mcp_audit`.

type Answer = (
  tool: string,
  read: (owner: Owner, moment: { now: Date; today: string }) => Promise<unknown>,
) => Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }>

type Shared = {
  answer: Answer
  mealDay: (owner: Owner, now: Date) => Promise<{ now: Date }>
  meals: Record<string, MealType>
  places: Record<'despensa' | 'nevera' | 'congelador', StorageLocation>
  confirmed: z.ZodLiteral<true>
  date: (what: string) => z.ZodOptional<z.ZodString>
}

export function registerPlanStockTools(server: McpServer, { answer, mealDay, meals, places, confirmed, date }: Shared) {
  const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  const place = z.enum(['despensa', 'nevera', 'congelador'])
  const name = z.string().min(2).max(80)
  const grams = z.number().positive().max(100000)

  server.registerTool(
    'cambiar_comida',
    {
      title: 'Cambiar una comida del plan por otra',
      description:
        'Elige otra opción de la dieta para una comida de hoy o de las próximas cuatro semanas, como «Cambiar» en la app; las opciones de cada comida están en dieta_vigente. Por defecto solo para el dueño del token («yo»); «casa» cambia la de todos y solo si la persona lo dice expresamente. Exactamente una de: «opcion»; «volver_al_turno» (quita la elección: «casa» vuelve a la del turno, «yo» a la de la casa); o «igual_para_todos» (quita las elecciones personales de todos, solo si se pide expresamente y con la «clave» de previsualizar_igual_para_todos). Una comida ya confirmada no se cambia. Para deshacer, vuelve a llamar con la opción de antes. Propón primero (comida, día, opción y para quién) y llama solo tras el sí.',
      inputSchema: z.object({
        comida: z.enum(['desayuno', 'media_manana', 'almuerzo', 'merienda', 'cena']),
        fecha: date('Día; por defecto, hoy'),
        opcion: z.string().min(2).max(200).optional().describe('Nombre de la opción de la dieta'),
        volver_al_turno: z.boolean().optional(),
        igual_para_todos: z.boolean().optional(),
        clave: z.string().max(32).optional().describe('La de previsualizar_igual_para_todos'),
        para: z.enum(['yo', 'casa']).default('yo'),
        confirmado: confirmed,
      }),
      annotations: write,
    },
    ({ comida, fecha, opcion, volver_al_turno, igual_para_todos, clave, para }) =>
      answer('cambiar_comida', async (owner, { now }) => {
        if ([opcion !== undefined, volver_al_turno === true, igual_para_todos === true].filter(Boolean).length !== 1) {
          return { hecho: false, motivo: 'Di una sola: la opción, volver_al_turno o igual_para_todos.' }
        }
        const day = (await mealDay(owner, now)).now
        const meal = meals[comida]
        return withResync(
          owner,
          now,
          igual_para_todos
            ? sameForAll(owner, { comida: meal, fecha, clave }, todayISO(day))
            : changeMeal(owner, { comida: meal, fecha, opcion, volver_al_turno, para }, day),
        )
      }),
  )
  server.registerTool(
    'traer_comida',
    {
      title: 'Traer la comida de otro día',
      description:
        'Pone en el almuerzo o la cena de un día (hoy por defecto) la comida de otro día de la misma semana, como «Traer la comida de otro día» en la app; el día de origen no cambia. Por defecto solo para el dueño del token («yo»); «casa» la pone para todos y solo si la persona lo dice expresamente. Una comida ya confirmada no se cambia. Para deshacer, llama con deshacer: true y la misma comida, fecha y para. Solo a petición expresa: propón primero (comida, día, de qué día y para quién) y llama solo tras el sí.',
      inputSchema: z.object({
        comida: z.enum(['almuerzo', 'cena']),
        fecha: date('Día de destino; por defecto, hoy'),
        desde: date('Día del que se trae; no hace falta al deshacer'),
        para: z.enum(['yo', 'casa']).default('yo'),
        deshacer: z.boolean().optional(),
        confirmado: confirmed,
      }),
      annotations: write,
    },
    ({ comida, fecha, desde, para, deshacer }) =>
      answer('traer_comida', async (owner, { now }) =>
        withResync(
          owner,
          now,
          bringMealWrite(owner, { comida: meals[comida], fecha, desde, para, deshacer }, (await mealDay(owner, now)).now),
        ),
      ),
  )
  server.registerTool(
    'anadir_stock',
    {
      title: 'Añadir stock a mano',
      description:
        'Apunta en casa un alimento del catálogo que no viene de la lista de la compra (para la lista está marcar_comprado). Sin sitio, el habitual del alimento. Lo que se lleva a ojo y los productos de casa solo apuntan que hay. Un plato ya cocinado, con guardar_plato_preparado. Propón primero y llama solo tras el sí.',
      inputSchema: z.object({ alimento: name, gramos: grams.optional(), sitio: place.optional(), confirmado: confirmed }),
      annotations: write,
    },
    ({ alimento, gramos, sitio }) =>
      answer('anadir_stock', (owner) => addStockByHand(owner, { alimento, gramos, sitio: sitio && places[sitio] })),
  )
  server.registerTool(
    'quitar_stock',
    {
      title: 'Quitar stock a mano',
      description:
        'Quita de casa un alimento o un plato preparado, gastado fuera del plan o tirado; las comidas del plan ya descuentan solas al confirmarlas. Alimento con gramos, plato con raciones, o todo: true si es todo lo que hay («no queda nada»: todos los envases de todos los sitios). Lo que se lleva a ojo y los productos de casa pasan a «no hay». Propón primero y llama solo tras el sí.',
      inputSchema: z.object({
        alimento: name.describe('Alimento o plato preparado'),
        gramos: grams.optional(),
        raciones: z.number().int().min(1).max(100).optional().describe('Solo platos preparados'),
        todo: z.boolean().optional(),
        motivo: z.enum(['gastado', 'tirado']).default('gastado'),
        sitio: place.optional().describe('Solo de este sitio'),
        confirmado: confirmed,
      }),
      annotations: { ...write, destructiveHint: true },
    },
    ({ alimento, gramos, raciones, todo, motivo, sitio }) =>
      answer('quitar_stock', (owner) =>
        removeStockByHand(owner, { alimento, gramos, raciones, todo, motivo, sitio: sitio && places[sitio] }),
      ),
  )
  server.registerTool(
    'guardar_plato_preparado',
    {
      title: 'Guardar un plato preparado en stock',
      description:
        'Apunta en casa raciones de un plato de la casa ya cocinado (las sobras), como «Añadir al stock» en la app. Sin sitio, la nevera. El plato que no exista se crea antes con crear_plato. Propón primero (plato, raciones, sitio) y llama solo tras el sí.',
      inputSchema: z.object({
        plato: name,
        raciones: z.number().int().min(1).max(100),
        sitio: place.optional(),
        confirmado: confirmed,
      }),
      annotations: write,
    },
    ({ plato, raciones, sitio }) =>
      answer('guardar_plato_preparado', (owner) => addPreparedDish(owner, { plato, raciones, sitio: sitio && places[sitio] })),
  )
  server.registerTool(
    'corregir_envase',
    {
      title: 'Corregir un envase del stock',
      description:
        'Como «Corregir» en la app: la cantidad exacta que queda de un envase (gramos, o raciones en un plato), si está abierto o cerrado y cuántos días lleva abierto; lo que no se diga no se toca y se guarda todo o nada. Para dejarlo a 0 usa quitar_stock. Si hay varios envases, se piden por su id («envase», en stock_de_casa). Al abrir uno de un lote puede separarse una unidad y quedar con otro id. Propón primero y llama solo tras el sí.',
      inputSchema: z.object({
        alimento: name.describe('Alimento o plato preparado'),
        envase: z.string().uuid().optional(),
        cantidad: grams.optional(),
        abierto: z.boolean().optional(),
        dias_abierto: z.number().int().min(0).max(3650).optional(),
        confirmado: confirmed,
      }),
      annotations: write,
    },
    ({ alimento, envase, cantidad, abierto, dias_abierto }) =>
      answer('corregir_envase', (owner, { today }) => fixStock(owner, { alimento, envase, cantidad, abierto, dias_abierto }, today)),
  )
  server.registerTool(
    'mover_stock',
    {
      title: 'Mover stock entre despensa, nevera y congelador',
      description:
        'Cambia de sitio un alimento (todo lo de ese sitio, o solo los gramos que digas) o un plato preparado (entero). Para deshacer, muévelo de vuelta. Propón primero y llama solo tras el sí.',
      inputSchema: z.object({
        nombre: name.describe('Alimento o plato preparado'),
        a: place,
        de: place.optional().describe('Solo hace falta si está en más de un sitio'),
        gramos: grams.optional(),
        confirmado: confirmed,
      }),
      annotations: write,
    },
    ({ nombre, a, de, gramos }) =>
      answer('mover_stock', (owner) => moveStockByHand(owner, { nombre, a: places[a], de: de && places[de], gramos })),
  )
}
