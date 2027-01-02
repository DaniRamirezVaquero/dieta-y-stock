import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod'
import type { MealType } from '@/lib/dietLabels'
import type { Owner } from './shared'
import { awayRule, markAway, unmarkAway } from './tools/awayWrite'
import { readPlanOrganization } from './tools/planOrganization'
import { withResync } from './tools/planResync'

// Gestionar el plan (#476): lo que se organiza en «Plan» además de elegir cada comida.

type Answer = (
  tool: string,
  read: (owner: Owner, moment: { now: Date; today: string }) => Promise<unknown>,
) => Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }>

type Common = {
  answer: Answer
  mealDay: (owner: Owner, now: Date) => Promise<{ now: Date; today: string }>
  date: (what: string) => z.ZodOptional<z.ZodString>
}

export function registerPlanManageReadTool(server: McpServer, { answer, mealDay, date }: Common) {
  server.registerTool(
    'organizacion_del_plan',
    {
      title: 'Ausencias y reglas del plan',
      description:
        'Lo organizado en «Plan» una semana (la actual por defecto): quién está fuera (tramos y comidas sueltas marcadas a mano) y las reglas semanales de «fuera» con su id. Para cambiarlo están marcar_fuera, quitar_fuera y regla_fuera.',
      inputSchema: z.object({ semana: date('Cualquier día de la semana; por defecto, la actual') }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    ({ semana }) =>
      answer('organizacion_del_plan', async (owner, { now }) =>
        readPlanOrganization(owner, { semana }, (await mealDay(owner, now)).today),
      ),
  )
}

export function registerPlanManageWriteTools(
  server: McpServer,
  { answer, mealDay, date, meals, confirmed }: Common & { meals: Record<string, MealType>; confirmed: z.ZodLiteral<true> },
) {
  const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  const meal = z.enum(['desayuno', 'media_manana', 'almuerzo', 'merienda', 'cena'])
  const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
  const fields = {
    quien: z.enum(['yo', 'otra', 'casa']).default('yo').describe('«otra» o «casa» solo si la persona lo dice expresamente'),
    desde: date('Primer día; por defecto, hoy'),
    hasta: date('Último día; por defecto, el mismo (máx. 31)'),
    comidas: z.array(meal).min(1).max(5).optional().describe('Sin ellas, los días enteros'),
    entradas: z
      .array(z.object({ fecha: day, comida: meal, quien: z.enum(['yo', 'otra']), tipo: z.enum(['mano', 'regla']) }))
      .min(1)
      .max(400)
      .optional()
      .describe('Solo para deshacer: las que devolvió la otra herramienta; sustituye a lo demás'),
    confirmado: confirmed,
  }
  type Args = { comidas?: Array<z.infer<typeof meal>> }
  const toMeals = <T extends Args>(input: T) => ({ ...input, comidas: input.comidas?.map((name) => meals[name]) })

  server.registerTool(
    'marcar_fuera',
    {
      title: 'Marcar fuera',
      description:
        'Marca que alguien come fuera, como «Fuera» y «Fuera varios días» en «Plan»: esas comidas no se planifican ni se compran. Sin comidas, días enteros; con ellas, solo esas (no registra lo comido: eso es confirmar_comida). Propón primero (quién, días y comidas) y llama solo tras el sí.',
      inputSchema: z.object(fields),
      annotations: write,
    },
    (input) =>
      answer('marcar_fuera', async (owner, { now }) => {
        const today = await mealDay(owner, now)
        return withResync(owner, now, markAway(owner, toMeals(input), today.now))
      }),
  )
  server.registerTool(
    'quitar_fuera',
    {
      title: 'Quitar que alguien está fuera',
      description:
        'Devuelve a casa lo marcado fuera. Sin comidas, días enteros: quita lo marcado a mano y avisa de lo que sigue fuera por una regla semanal. Con comidas, cada una vuelve a casa, también si venía de una regla (solo ese día). Propón primero y llama solo tras el sí.',
      inputSchema: z.object(fields),
      annotations: { ...write, destructiveHint: true },
    },
    (input) =>
      answer('quitar_fuera', async (owner, { now }) => {
        const today = await mealDay(owner, now)
        return withResync(owner, now, unmarkAway(owner, toMeals(input), today.now))
      }),
  )
  server.registerTool(
    'regla_fuera',
    {
      title: 'Regla semanal de fuera',
      description:
        'Crea o quita una regla de «Fuera cada semana» (quién, comida, días de la semana, desde y hasta). Cada persona pone las suyas; las de la otra, solo quien administra la casa. No se editan: para cambiar una, quítala y crea otra. Quitar una ya empezada no cambia los días pasados. Propón primero y llama solo tras el sí.',
      inputSchema: z.object({
        accion: z.enum(['crear', 'quitar']),
        quien: z.enum(['yo', 'otra']).default('yo'),
        comida: meal.optional().describe('Al crear'),
        dias: z.array(z.number().int().min(1).max(7)).min(1).max(7).optional().describe('Al crear: 1 = lunes … 7 = domingo'),
        desde: date('Al crear; por defecto, hoy'),
        hasta: date('Al crear; sin él, sin fin'),
        id: z.string().uuid().optional().describe('Al quitar: el de organizacion_del_plan'),
        confirmado: confirmed,
      }),
      annotations: { ...write, destructiveHint: true },
    },
    ({ accion, quien, comida, dias, desde, hasta, id }) =>
      answer('regla_fuera', (owner, { now }) =>
        withResync(
          owner,
          now,
          awayRule(
            owner,
            accion === 'quitar' ? { accion, id } : { accion, quien, comida: comida && meals[comida], dias, desde, hasta },
            now,
          ),
        ),
      ),
  )
}
