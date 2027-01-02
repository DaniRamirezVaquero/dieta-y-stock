import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod'
import type { MealType } from '@/lib/dietLabels'
import type { Owner } from './shared'
import { awayRule, markAway, unmarkAway } from './tools/awayWrite'
import { readPlanOrganization } from './tools/planOrganization'
import { previewExclusion, setExclusion } from './tools/exclusions'
import { previewSameForAll } from './tools/sameForAll'
import { batch, rotationWeek, weekChoices } from './tools/weekWrite'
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

export function registerPlanManageReadTool(server: McpServer, { answer, mealDay, date, meals }: Common & { meals: Record<string, MealType> }) {
  server.registerTool(
    'organizacion_del_plan',
    {
      title: 'Lo organizado en el plan',
      description:
        'Lo organizado en «Plan» una semana (la actual por defecto): quién está fuera (tramos y comidas sueltas marcadas a mano), las reglas semanales de «fuera» con su id, las tandas guardadas con su id y las que se pueden preparar, y la semana de la dieta. Para cambiarlo están marcar_fuera, quitar_fuera, regla_fuera, tanda, cambiar_semana_rotacion y elecciones_semana.',
      inputSchema: z.object({ semana: date('Cualquier día de la semana; por defecto, la actual') }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    ({ semana }) =>
      answer('organizacion_del_plan', async (owner, { now }) =>
        readPlanOrganization(owner, { semana }, (await mealDay(owner, now)).today),
      ),
  )
  server.registerTool(
    'previsualizar_igual_para_todos',
    {
      title: 'Qué se pierde al dejar una comida igual para todos',
      description:
        'Antes de cambiar_comida con igual_para_todos: dice qué elecciones propias se quitarían de una comida (de la otra persona, solo que la hay) y da la «clave» que hay que pasar. No escribe.',
      inputSchema: z.object({
        comida: z.enum(['desayuno', 'media_manana', 'almuerzo', 'merienda', 'cena']),
        fecha: date('Día; por defecto, hoy'),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    ({ comida, fecha }) =>
      answer('previsualizar_igual_para_todos', async (owner, { now }) =>
        previewSameForAll(owner, { comida: meals[comida], fecha }, (await mealDay(owner, now)).today),
      ),
  )
  server.registerTool(
    'previsualizar_no_lo_como',
    {
      title: 'Cómo quedan los platos sin un alimento',
      description:
        'Antes de no_lo_como con «guardar»: los platos afectados, los gramos y la diferencia de kcal para quien habla, o por qué no se puede. No escribe.',
      inputSchema: z.object({
        alimento: z.string().min(2).max(80),
        sustituto: z.string().min(2).max(80).optional().describe('Lo que come en su lugar; sin él, nada'),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    ({ alimento, sustituto }) =>
      answer('previsualizar_no_lo_como', async (owner, { now }) =>
        previewExclusion(owner, { alimento, sustituto }, (await mealDay(owner, now)).today),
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
  const monday = date('Cualquier día de la semana; por defecto, la actual')
  server.registerTool(
    'tanda',
    {
      title: 'Preparar o deshacer una tanda',
      description:
        'Como «Tandas» en «Plan»: preparar cocina de una vez un plato apto para tanda que sale en 2 o más comidas de la semana (sin comidas, todas las que lo llevan), el día que se diga (como mucho 2 antes de la primera); deshacer, por su id. No mueve stock. Mira antes organizacion_del_plan, propón y llama solo tras el sí.',
      inputSchema: z.object({
        accion: z.enum(['preparar', 'deshacer']),
        plato: z.string().min(2).max(80).optional().describe('Al preparar'),
        comidas: z.array(z.object({ fecha: day, comida: meal })).min(2).max(35).optional(),
        dia_cocinar: date('Al preparar; por defecto, el de la primera comida'),
        semana: monday,
        id: z.string().uuid().optional().describe('Al deshacer'),
        confirmado: confirmed,
      }),
      annotations: { ...write, destructiveHint: true },
    },
    ({ accion, plato, comidas, dia_cocinar, semana, id }) =>
      answer('tanda', async (owner, { now }) => {
        const { today } = await mealDay(owner, now)
        const wanted = comidas?.map((item) => ({ fecha: item.fecha, comida: meals[item.comida] }))
        return withResync(
          owner,
          now,
          batch(owner, accion === 'deshacer' ? { accion, id } : { accion, plato, comidas: wanted, dia_cocinar, semana }, today),
        )
      }),
  )
  server.registerTool(
    'cambiar_semana_rotacion',
    {
      title: 'Cambiar la semana de la dieta',
      description:
        'Como «Semana de la dieta» en «Plan»: desde un lunes (el de esta semana por defecto), pone la dieta en otra semana de su rotación, o vuelve al orden normal. Mira antes organizacion_del_plan: si esa semana tiene elecciones o tandas, dejan de verse, y hay que decirlo antes del sí. Propón y llama solo tras el sí.',
      inputSchema: z.object({
        lunes: monday,
        semana: z.number().int().min(1).max(4).optional().describe('Semana de la dieta'),
        orden_normal: z.boolean().optional(),
        dieta: z.string().min(2).max(120).optional().describe('Solo si hay varias'),
        confirmado: confirmed,
      }),
      annotations: write,
    },
    ({ lunes, semana, orden_normal, dieta }) =>
      answer('cambiar_semana_rotacion', async (owner, { now }) =>
        withResync(owner, now, rotationWeek(owner, { lunes, semana, orden_normal, dieta }, (await mealDay(owner, now)).today)),
      ),
  )
  server.registerTool(
    'elecciones_semana',
    {
      title: 'Elecciones de toda la semana',
      description:
        'Las de la casa, como en «Plan»: «toda_la_semana» pone una opción en esa comida todos los días que quedan; «copiar» trae las elecciones de una de las cuatro semanas anteriores (sin ausencias ni tandas); «restaurar» repone el «antes» que devolvieron las otras dos. No toca comidas ya confirmadas. Propón primero y llama solo tras el sí.',
      inputSchema: z.object({
        accion: z.enum(['toda_la_semana', 'copiar', 'restaurar']),
        comida: meal.optional().describe('toda_la_semana'),
        opcion: z.string().min(2).max(200).optional().describe('toda_la_semana'),
        lunes: monday,
        desde_lunes: date('copiar: semana de origen; por defecto, la anterior a la de destino'),
        antes: z
          .array(z.object({ fecha: day, comida: meal, opcion_id: z.string().uuid().nullable(), desde_dia: day.nullable().optional() }))
          .min(1)
          .max(100)
          .optional()
          .describe('restaurar'),
        confirmado: confirmed,
      }),
      annotations: write,
    },
    ({ accion, comida, opcion, lunes, desde_lunes, antes }) =>
      answer('elecciones_semana', async (owner, { now }) => {
        const { today } = await mealDay(owner, now)
        const input =
          accion === 'toda_la_semana'
            ? { accion, comida: comida && meals[comida], opcion, lunes }
            : accion === 'copiar'
              ? { accion, desde_lunes, lunes }
              : { accion, antes: antes?.map((item) => ({ ...item, comida: meals[item.comida] })) }
        return withResync(owner, now, weekChoices(owner, input, today))
      }),
  )
  server.registerTool(
    'no_lo_como',
    {
      title: 'No lo como',
      description:
        'Como «No lo como» en la app, solo para quien habla: «guardar» marca un alimento (o cambia lo que va en su lugar) y «quitar» vuelve a comerlo. Si es principal en algún plato, el sustituto es obligatorio y debe estar en el catálogo (si no, créalo antes con crear_alimento). Enseña previsualizar_no_lo_como antes y llama solo tras el sí.',
      inputSchema: z.object({
        accion: z.enum(['guardar', 'quitar']),
        alimento: z.string().min(2).max(80),
        sustituto: z.string().min(2).max(80).optional(),
        confirmado: confirmed,
      }),
      annotations: { ...write, destructiveHint: true },
    },
    ({ accion, alimento, sustituto }) =>
      answer('no_lo_como', async (owner, { now }) =>
        withResync(owner, now, setExclusion(owner, { accion, alimento, sustituto }, (await mealDay(owner, now)).today)),
      ),
  )
}
