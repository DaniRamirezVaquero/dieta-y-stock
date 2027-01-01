import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod'
import type { MealType } from '@/lib/dietLabels'
import type { StorageLocation } from '@/lib/catalogLabels'
import type { Owner } from './shared'
import { bringMealWrite, changeMeal } from './tools/planWrite'
import { addStockByHand, moveStockByHand, removeStockByHand } from './tools/stockWrite'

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
        'Elige otra opción de la dieta para una comida de hoy o de las próximas cuatro semanas, como «Cambiar» en la app; las opciones de cada comida están en dieta_vigente. Por defecto solo para el dueño del token («yo»); «casa» cambia la de todos y solo si la persona lo dice expresamente. Una comida ya confirmada no se cambia. Para deshacer, vuelve a llamar con la opción de antes. Propón primero (comida, día, opción y para quién) y llama solo tras el sí.',
      inputSchema: z.object({
        comida: z.enum(['desayuno', 'media_manana', 'almuerzo', 'merienda', 'cena']),
        fecha: date('Día; por defecto, hoy'),
        opcion: z.string().min(2).max(200).describe('Nombre de la opción de la dieta'),
        para: z.enum(['yo', 'casa']).default('yo'),
        confirmado: confirmed,
      }),
      annotations: write,
    },
    ({ comida, fecha, opcion, para }) =>
      answer('cambiar_comida', async (owner, { now }) =>
        changeMeal(owner, { comida: meals[comida], fecha, opcion, para }, (await mealDay(owner, now)).now),
      ),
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
        bringMealWrite(owner, { comida: meals[comida], fecha, desde, para, deshacer }, (await mealDay(owner, now)).now),
      ),
  )
  server.registerTool(
    'anadir_stock',
    {
      title: 'Añadir stock a mano',
      description:
        'Apunta en casa un alimento del catálogo que no viene de la lista de la compra (para la lista está marcar_comprado). Sin sitio, el habitual del alimento. Lo que se lleva a ojo solo apunta que hay. Propón primero y llama solo tras el sí.',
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
        'Quita de casa un alimento gastado fuera del plan o tirado; las comidas del plan ya descuentan solas al confirmarlas. Con gramos, o todo: true si es todo lo que hay. Lo que se lleva a ojo pasa a «no hay». Propón primero y llama solo tras el sí.',
      inputSchema: z.object({
        alimento: name,
        gramos: grams.optional(),
        todo: z.boolean().optional(),
        motivo: z.enum(['gastado', 'tirado']).default('gastado'),
        sitio: place.optional().describe('Solo de este sitio'),
        confirmado: confirmed,
      }),
      annotations: { ...write, destructiveHint: true },
    },
    ({ alimento, gramos, todo, motivo, sitio }) =>
      answer('quitar_stock', (owner) =>
        removeStockByHand(owner, { alimento, gramos, todo, motivo, sitio: sitio && places[sitio] }),
      ),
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
