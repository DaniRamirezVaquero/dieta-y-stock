import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod'
import type { MealType } from '@/lib/dietLabels'
import type { Owner } from './shared'
import { lightenDay, readLighten } from './tools/lightenDay'
import { changeShake } from './tools/shakeWrite'

// El batido y aligerar un exceso (issue 477).

type Answer = (
  tool: string,
  read: (owner: Owner, moment: { now: Date; today: string }) => Promise<unknown>,
) => Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }>

type Shared = {
  answer: Answer
  mealDay: (owner: Owner, now: Date) => Promise<{ now: Date; today: string }>
  meals: Record<'desayuno' | 'media_manana' | 'almuerzo' | 'merienda' | 'cena', MealType>
  confirmed: z.ZodLiteral<true>
  date: (what: string) => z.ZodOptional<z.ZodString>
}

const comida = z.enum(['desayuno', 'media_manana', 'almuerzo', 'merienda', 'cena'])

export function registerLightenPreviewTool(server: McpServer, { answer, mealDay }: Pick<Shared, 'answer' | 'mealDay'>) {
  server.registerTool(
    'propuesta_aligerar',
    {
      title: 'Propuesta para aligerar el exceso de hoy',
      description:
        'Solo hoy y solo mi día: si la previsión se pasa de las kcal, la propuesta que calcula la app (gramos antes y después por comida, cómo queda la previsión) y las cenas ligeras posibles con su clave. No guarda nada. No propongas gramos tuyos: los calcula la app.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    () =>
      answer('propuesta_aligerar', async (owner, { now }) => {
        const day = await mealDay(owner, now)
        return readLighten(owner, day.today, day.now)
      }),
  )
}

export function registerDayWriteTools(server: McpServer, { answer, mealDay, meals, confirmed, date }: Shared) {
  const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  server.registerTool(
    'batido_del_dia',
    {
      title: 'Cambiar el batido de un día',
      description:
        'Añade, cambia de dosis, quita, mueve (entre media mañana y merienda) o cambia de modo (además o en vez de la comida) el batido de un día. Solo vale lo que la app ofrece: está en «batido.se_puede» de plan_del_dia, con su dosis; propónlo tal cual y llama solo tras el sí, con esos gramos. Tomarlo se marca al confirmar la comida. Por defecto, mi batido («yo»); «otra» solo si la persona lo dice expresamente.',
      inputSchema: z.object({
        accion: z.enum(['anadir', 'cambiar_dosis', 'quitar', 'mover', 'cambiar_modo']),
        comida: comida.optional().describe('Donde queda el batido; necesaria si hay varias posibles'),
        modo: z.enum(['ademas', 'en_vez']).optional().describe('«ademas» acompaña a la comida; «en_vez» la sustituye'),
        gramos: z.number().positive().max(2000).optional().describe('Los gramos que enseñaste: si ya no son los de la app, no se guarda'),
        fecha: date('Día; por defecto, hoy'),
        quien: z.enum(['yo', 'otra']).default('yo').describe('«yo» es el dueño del token; «otra», la otra persona de la casa'),
        confirmado: confirmed,
      }),
      annotations: { ...write, destructiveHint: true },
    },
    ({ accion, comida: meal, modo, gramos, fecha, quien }) =>
      answer('batido_del_dia', async (owner, { now }) => {
        const day = await mealDay(owner, now)
        return changeShake(owner, { accion, comida: meal && meals[meal], modo, gramos, quien, fecha: fecha ?? day.today }, day.now, day.today)
      }),
  )
  server.registerTool(
    'aligerar_dia',
    {
      title: 'Aligerar el exceso de hoy',
      description:
        'Acepta, rechaza o deshace la propuesta de propuesta_aligerar (solo hoy, solo mi día). Para aceptar, manda la previsión «prevision_si_acepta_kcal» que enseñaste y, si lleva cena ligera, la clave de la elegida: si al calcularlo ha cambiado no guarda nada y devuelve la de ahora. «deshacer» devuelve una comida («comida») o todas; lo confirmado o cocinado no se toca. Editar gramos sueltos se hace en la app. Propón primero y llama solo tras el sí.',
      inputSchema: z.object({
        accion: z.enum(['aceptar', 'rechazar', 'deshacer']),
        cena: z.string().min(1).max(500).optional().describe('Clave de la cena ligera elegida'),
        prevision_kcal: z.number().min(0).max(20000).optional().describe('Al aceptar: la previsión que se enseñó'),
        comida: comida.optional().describe('Solo al deshacer: una comida'),
        confirmado: confirmed,
      }),
      annotations: { ...write, destructiveHint: true },
    },
    ({ accion, cena, prevision_kcal, comida: meal }) =>
      answer('aligerar_dia', async (owner, { now }) => {
        const day = await mealDay(owner, now)
        return lightenDay(owner, { accion, cena, prevision_kcal, comida: meal && meals[meal], fecha: day.today }, day.now)
      }),
  )
}
