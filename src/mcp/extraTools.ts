import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod'
import type { Owner } from './shared'
import { manageExtra, saveExtra } from './tools/extraMealManage'

// Comida puntual completa (issue 477): crear o editar, confirmar, deshacer y borrar. Solo con el token de escritura,
// con `confirmado: true` y auditado.

type Answer = (
  tool: string,
  read: (owner: Owner, moment: { now: Date; today: string }) => Promise<unknown>,
) => Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }>

type Shared = { answer: Answer; confirmed: z.ZodLiteral<true> }

const quien = z.enum(['yo', 'otra']).describe('«yo» es el dueño del token; «otra», la otra persona de la casa')

const person = z
  .object({
    quien,
    alimentos: z
      .array(z.object({ alimento: z.string().min(2).max(80), gramos: z.number().positive().max(20000) }))
      .min(1)
      .max(50)
      .optional()
      .describe('Alimentos del catálogo de casa, con gramos: salen del stock al confirmar'),
    estimacion: z
      .object({
        texto: z.string().trim().min(1).max(500).describe('Lo que come, tal como te lo contó'),
        kcal: z.number().positive().max(5000),
        proteina_g: z.number().min(0).max(400),
        hidratos_g: z.number().min(0).max(700),
        grasa_g: z.number().min(0).max(400),
      })
      .optional()
      .describe('Macros estimados por ti: no sale nada del stock'),
  })
  .refine((value) => (value.alimentos === undefined) !== (value.estimacion === undefined), {
    message: 'Cada persona va con «alimentos» o con «estimacion», no las dos',
  })

const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
const date = z.iso.date('Fecha no válida: usa AAAA-MM-DD')
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora no válida: usa HH:MM')

export function registerExtraMealTools(server: McpServer, { answer, confirmed }: Shared) {
  server.registerTool(
    'guardar_comida_puntual',
    {
      title: 'Guardar una comida puntual',
      description:
        'Crea o edita (con «id», el de plan_del_dia) una comida puntual con fecha y hora, como en la app: con alimentos de casa (salen del stock al confirmar) o con estimación tuya; fuera de casa solo estimación. Hoy o futura queda pendiente; una pasada (hasta 7 días) se guarda como hecha. La fecha y la hora son obligatorias: si la persona no dice la hora, pregúntala; no manda ningún aviso. Al editar, quien no se menciona se queda como estaba («quitar» la saca). Una confirmada se deshace antes. Para «he comido esto, estimado» vale anadir_comida_puntual. Propón primero (título, fecha, hora, qué y para quién) y llama solo tras el sí.',
      inputSchema: z.object({
        id: z.uuid().optional().describe('Solo para editar'),
        titulo: z.string().trim().min(1).max(80).optional().describe('Título corto'),
        fecha: date,
        hora: time,
        fuera: z.boolean().optional().describe('Fuera de casa; por defecto, no (o lo que tuviera al editar)'),
        personas: z.array(person).max(2).default([]).describe('Por defecto solo «yo»; «otra» solo si la persona lo dice'),
        quitar: z.array(quien).max(2).optional().describe('Solo al editar: personas que dejan de estar'),
        confirmado: confirmed,
      }),
      annotations: write,
    },
    ({ confirmado: _yes, ...input }) =>
      answer('guardar_comida_puntual', (owner, { now }) => saveExtra(owner, input, now)),
  )
  server.registerTool(
    'comida_puntual',
    {
      title: 'Confirmar, deshacer o borrar una comida puntual',
      description:
        'Sobre una comida puntual de plan_del_dia (por su «id»): «confirmar» (se ha comido: sale del stock lo de alimentos; no vale con fecha futura ni de hace más de 7 días), «deshacer» (vuelve a pendiente y el stock regresa) o «borrar» (la quita entera y devuelve el stock; si incluye a la otra persona, hace falta «otra» en «personas»). Por defecto solo «yo». Propón primero y llama solo tras el sí.',
      inputSchema: z.object({
        id: z.uuid(),
        accion: z.enum(['confirmar', 'deshacer', 'borrar']),
        personas: z.array(quien).min(1).max(2).default(['yo']),
        confirmado: confirmed,
      }),
      annotations: { ...write, destructiveHint: true },
    },
    ({ id, accion, personas }) =>
      answer('comida_puntual', (owner, { now }) => manageExtra(owner, { id, accion, personas: [...new Set(personas)] }, now)),
  )
}
