import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod'
import type { Owner } from './shared'
import { readSwap, replaceInDiet } from './tools/dietSwap'
import { importTicket, reviewTicket } from './tools/ticket'

// Sustituir en la dieta vigente y el ticket de Mercadona (issue 475): una lectura (también con el token de lectura) y
// una escritura confirmada para cada uno.

type Answer = (
  tool: string,
  read: (owner: Owner, moment: { now: Date; today: string }) => Promise<unknown>,
) => Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }>

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
const WRITE = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false }

const foodName = z.string().trim().min(1).max(80)
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const swapShape = { de: foodName.describe('El alimento que hay ahora en la dieta'), por: foodName.describe('El que lo sustituye, ya en el catálogo') }

const lineFields = {
  descripcion: z.string().trim().min(1).max(60).describe('Tal cual en el ticket'),
  unidades: z.number().int().min(1).max(999).optional(),
  peso_kg: z.number().positive().max(100).optional().describe('Solo en las líneas a peso'),
}
const header = {
  codigo: z.string().trim().min(1).max(40).describe('Número de factura simplificada; nada más de la cabecera'),
  fecha: isoDate.describe('Fecha de compra'),
}
const PRIVACY = 'Manda solo el número de factura, la fecha y las líneas: nunca importes, tienda, teléfono ni datos de pago.'

export function registerSwapTicketReadTools(server: McpServer, { answer }: { answer: Answer }) {
  server.registerTool(
    'previsualizar_sustitucion',
    {
      title: 'Ver qué cambia al sustituir un alimento',
      description:
        'Antes de sustituir_en_dieta: qué comidas de la dieta vigente cambian, qué platos y opciones propias (y cuáles usan también otras dietas), los macros por 100 g de los dos alimentos y el id de la dieta.',
      inputSchema: z.object(swapShape),
      annotations: READ_ONLY,
    },
    ({ de, por }) => answer('previsualizar_sustitucion', (owner, { today }) => readSwap(owner, { de, por }, today)),
  )
  server.registerTool(
    'revisar_ticket',
    {
      title: 'Revisar un ticket de Mercadona',
      description:
        `Con un ticket ya leído, dice por línea si es conocida, propuesta, ignorada o sin emparejar, el alimento y gramos por unidad, la semana de compra, lo marcado a mano que el ticket sustituiría y si ya está importado. No escribe. ${PRIVACY}`,
      inputSchema: z.object({ ...header, lineas: z.array(z.object(lineFields)).min(1).max(200) }),
      annotations: READ_ONLY,
    },
    (ticket) => answer('revisar_ticket', (owner) => reviewTicket(owner, ticket)),
  )
}

export function registerSwapTicketWriteTools(server: McpServer, { answer, confirmed }: { answer: Answer; confirmed: z.ZodLiteral<true> }) {
  server.registerTool(
    'sustituir_en_dieta',
    {
      title: 'Sustituir un alimento en la dieta vigente',
      description:
        'Cambia un alimento por otro en la dieta vigente (no en las antiguas ni las próximas; la app cambia todas). Los platos y las opciones propias son de la casa y cambian para todas las personas. Antes llama a previsualizar_sustitucion, enseña qué comidas y platos cambian y los macros, y pide un sí; «dieta» es el id que te dio. No hay deshacer seguro.',
      inputSchema: z.object({ ...swapShape, dieta: z.string().uuid(), confirmado: confirmed }),
      annotations: WRITE,
    },
    ({ de, por, dieta }) =>
      answer('sustituir_en_dieta', (owner, { today, now }) => replaceInDiet(owner, { de, por, dieta }, today, { now })),
  )
  server.registerTool(
    'importar_ticket',
    {
      title: 'Importar un ticket de Mercadona al stock',
      description:
        `Mete al stock un ticket ya revisado con revisar_ticket. Cada línea lleva una decisión: «alimento» (con gramos_por_unidad salvo a peso o de casa), «ignorar» (para siempre) o «saltar» (esta vez). Lo que no existe se crea antes, con crear_alimento o producto_de_casa y su propio sí. Enseña todas las líneas, pregunta las dudosas una a una y pide un sí al conjunto; avisa de las saltadas, porque el ticket no se puede volver a importar. «dos_compras» en una línea: lo marcado a mano es otra compra y no se sustituye. Si una línea no queda resuelta, no escribe nada. ${PRIVACY}`,
      inputSchema: z.object({
        ...header,
        semana: isoDate.optional().describe('Lunes de la lista a la que va; por defecto, el de revisar_ticket'),
        lineas: z
          .array(
            z.object({
              ...lineFields,
              alimento: foodName.optional(),
              gramos_por_unidad: z.number().positive().max(50000).optional(),
              ignorar: z.boolean().optional(),
              saltar: z.boolean().optional(),
              dos_compras: z.boolean().optional(),
            }),
          )
          .min(1)
          .max(200),
        confirmado: confirmed,
      }),
      annotations: WRITE,
    },
    ({ codigo, fecha, semana, lineas }) =>
      answer('importar_ticket', (owner) => importTicket(owner, { codigo, fecha, semana, lineas })),
  )
}
