import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod'
import type { MealType } from '@/lib/dietLabels'
import type { Owner } from './shared'
import { confirmMealWrite, previewMeal, replaceMealWrite, type ConfirmMealInput } from './tools/confirmMealWrite'
import { undoMealWrite } from './tools/undoMealWrite'

// Confirmar, corregir, previsualizar y deshacer comidas del plan (fase 26 A6, issues 69 y 477).

type Answer = (
  tool: string,
  read: (owner: Owner, moment: { now: Date; today: string }) => Promise<unknown>,
) => Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }>

type Shared = {
  answer: Answer
  mealDay: (owner: Owner, now: Date) => Promise<{ today: string }>
  meals: Record<'desayuno' | 'media_manana' | 'almuerzo' | 'merienda' | 'cena', MealType>
  confirmed: z.ZodLiteral<true>
  date: (what: string) => z.ZodOptional<z.ZodString>
}

const name = z.string().min(2).max(80)
const grams = z.number().min(0).max(5000)
const comida = z.enum(['desayuno', 'media_manana', 'almuerzo', 'merienda', 'cena'])

const otherItem = z
  .object({
    alimento: name.optional().describe('Un alimento del catálogo, con gramos'),
    plato: name.optional().describe('Un plato cocinado ahora: entra con la ración de la app'),
    sobras: name.optional().describe('Un plato preparado que hay en casa, por raciones'),
    gramos: grams.optional(),
    raciones: z.number().int().min(1).max(100).optional(),
    ingredientes: z
      .array(z.object({ alimento: name, gramos: grams }))
      .max(20)
      .optional()
      .describe('Solo con «plato»: gramos corregidos de sus ingredientes'),
  })
  .refine((item) => [item.alimento, item.plato, item.sobras].filter((value) => value !== undefined).length === 1, {
    message: 'Cada cosa es un «alimento», un «plato» o unas «sobras»',
  })

const adjustment = z
  .object({
    quien: z.enum(['yo', 'otra', 'olla']).describe('«olla» corrige lo que sale de la olla compartida'),
    alimento: name.optional().describe('El alimento (o plato preparado) de la comida que se corrige o se cambia'),
    gramos: grams.optional().describe('Lo que comió de verdad; 0 = no lo tomó. Con cambiar_por, los del alimento nuevo (sin ellos, los equivalentes)'),
    raciones: z.number().int().min(0).max(100).optional().describe('Solo platos preparados: raciones gastadas'),
    cambiar_por: name.optional().describe('Otro alimento en lugar del planificado'),
    anadir: name.optional().describe('Un alimento suelto que no estaba, con sus gramos'),
  })
  .refine((item) => (item.alimento === undefined) !== (item.anadir === undefined), {
    message: 'Cada ajuste va sobre un «alimento» o es un «anadir»',
  })

const fields = {
  comida,
  estado: z
    .enum(['comida', 'saltada', 'fuera', 'otra_cosa', 'libre'])
    .describe(
      '«comida» = se comió lo planificado (con ajustes si cambió algo); «saltada» = no se comió; «fuera» = fuera de casa, con texto y macros estimados; «otra_cosa» = comió otra cosa en casa, con «comido»; «libre» = solo en comidas libres',
    ),
  texto: z.string().trim().min(1).max(500).optional().describe('Solo «fuera» o «libre» estimada: lo que comió, tal como te lo contó'),
  personas: z
    .array(
      z.object({
        quien: z.enum(['yo', 'otra']).describe('«yo» es el dueño del token; «otra», la otra persona de la casa'),
        kcal: z.number().positive().max(5000).optional().describe('Solo «fuera» o «libre» estimada: kcal'),
        proteina_g: z.number().min(0).max(400).optional().describe('Proteína estimada en gramos'),
        hidratos_g: z.number().min(0).max(700).optional().describe('Hidratos estimados en gramos'),
        grasa_g: z.number().min(0).max(400).optional().describe('Grasa estimada en gramos'),
        comido: z.array(otherItem).min(1).max(15).optional().describe('Solo «otra_cosa»: lo que comió'),
        tamano: z.enum(['ligera', 'normal', 'copiosa']).optional().describe('Solo «libre» sin estimar; «normal» quita la marca'),
      }),
    )
    .min(1)
    .max(2)
    .refine((people) => new Set(people.map((person) => person.quien)).size === people.length, {
      message: 'Cada persona puede ir una sola vez',
    })
    .describe('Una entrada por persona; por defecto solo «yo»'),
  ajustes: z
    .array(adjustment)
    .max(30)
    .optional()
    .describe('Solo con estado «comida»: otras cantidades, cambios y añadidos (lo planificado, en plan_del_dia)'),
}

const RULES =
  ' Estados: «comida» es lo planificado (con ajustes para otras cantidades, la olla compartida, raciones de un plato preparado, cambiar un alimento por otro o añadir uno suelto, que sale del stock); «saltada» sin macros ni stock; «fuera» con el texto y los macros estimados por ti (sin Gemini), sin stock; «otra_cosa» es que comió otra cosa en casa, con alimentos, platos cocinados ahora o sobras de «comido», que salen del stock (lo que no exista se crea antes con crear_alimento o crear_plato); «libre» solo en comidas libres (tamaño, o texto con macros). Por defecto solo para el dueño del token («yo»); añade «otra» solo si la persona dice expresamente que también es para la otra persona de la casa. Sin fecha, hoy; nada futuro ni de hace más de 7 días.'

export function registerMealPreviewTool(server: McpServer, { answer, mealDay, meals, date }: Omit<Shared, 'confirmed'>) {
  server.registerTool(
    'previsualizar_comida',
    {
      title: 'Previsualizar una confirmación',
      description: `Calcula sin guardar nada lo que haría confirmar_comida o corregir_comida: mis macros, lo que saldría del stock y lo que falta. Úsala para proponer cifras exactas antes del sí.${RULES}`,
      inputSchema: z.object({ ...fields, fecha: date('Día; por defecto, hoy') }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    ({ comida, fecha, ...input }) =>
      answer('previsualizar_comida', async (owner, { now }) => {
        const day = await mealDay(owner, now)
        return previewMeal(owner, { ...(input as Omit<ConfirmMealInput, 'comida'>), comida: meals[comida], fecha: fecha ?? day.today }, now)
      }),
  )
}

export function registerMealWriteTools(server: McpServer, { answer, mealDay, meals, confirmed, date }: Shared) {
  const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  const schema = z.object({ ...fields, fecha: date('Día; por defecto, hoy'), confirmado: confirmed })
  const save = (tool: string, send: typeof confirmMealWrite) =>
    ({ comida, fecha, confirmado: _yes, ...input }: z.infer<typeof schema>) =>
      answer(tool, async (owner, { now }) => {
        const day = await mealDay(owner, now)
        return send(owner, { ...(input as Omit<ConfirmMealInput, 'comida'>), comida: meals[comida], fecha: fecha ?? day.today }, now)
      })

  server.registerTool(
    'confirmar_comida',
    {
      title: 'Confirmar una comida del plan',
      description: `Confirma una comida del plan como en la app, con sus macros y su descuento de stock (incluida la olla o tanda si toca); una ya confirmada no se pisa: para cambiarla está corregir_comida.${RULES} Antes de llamar, propón lo que se va a guardar (con previsualizar_comida) y llama solo tras el sí.`,
      inputSchema: schema,
      annotations: write,
    },
    save('confirmar_comida', confirmMealWrite),
  )
  server.registerTool(
    'corregir_comida',
    {
      title: 'Corregir una comida del plan ya confirmada',
      description: `Sustituye el registro de una comida del plan ya confirmada, también la autoconfirmada por la app según el plan cuando lo que fue es otra cosa: deshace lo anterior (devuelve su stock) y apunta lo nuevo todo o nada, igual que editarla en la app. Si no estaba confirmada no crea nada: para eso está confirmar_comida.${RULES} Antes de llamar, propón lo que se va a guardar (con previsualizar_comida) y llama solo tras el sí.`,
      inputSchema: schema,
      annotations: write,
    },
    save('corregir_comida', replaceMealWrite),
  )
  server.registerTool(
    'deshacer_confirmacion',
    {
      title: 'Deshacer una confirmación',
      description:
        'Quita el registro de una comida del plan sin poner otro, como «Deshacer» en la app: lo que salió del stock vuelve. Avisa antes de que la comida queda pendiente y la app ya no la apunta sola (si lo que fue es otra cosa, usa corregir_comida, que lo hace en un paso). Por defecto solo para el dueño del token («yo»). Propón primero (comida, día y para quién) y llama solo tras el sí.',
      inputSchema: z.object({
        comida,
        fecha: date('Día; por defecto, hoy'),
        personas: z.array(z.enum(['yo', 'otra'])).min(1).max(2).default(['yo']),
        confirmado: confirmed,
      }),
      annotations: { ...write, destructiveHint: true },
    },
    ({ comida, fecha, personas }) =>
      answer('deshacer_confirmacion', async (owner, { now }) => {
        const day = await mealDay(owner, now)
        return undoMealWrite(owner, { comida: meals[comida], fecha: fecha ?? day.today, personas: [...new Set(personas)] }, now)
      }),
  )
}
