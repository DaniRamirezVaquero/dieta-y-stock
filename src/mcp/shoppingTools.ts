import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod'
import { HOUSEHOLD_UNITS } from '@/lib/householdUnits'
import type { Owner } from './shared'
import { householdItem } from './tools/householdWrite'
import { adjustShopping, setMargin } from './tools/shoppingAdjust'

// Productos de casa y ajustes de la compra (issue 475). Como las demás escrituras: solo con el token de escritura, con
// `confirmado: true` y auditadas en `mcp_audit`.

type Answer = (
  tool: string,
  read: (owner: Owner, moment: { now: Date; today: string }) => Promise<unknown>,
) => Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }>

type Shared = { answer: Answer; confirmed: z.ZodLiteral<true> }

const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }

export function registerShoppingTools(server: McpServer, { answer, confirmed }: Shared) {
  server.registerTool(
    'producto_de_casa',
    {
      title: 'Productos de casa',
      description:
        'Lo que no es comida (papel higiénico, detergente…). accion «crear» lo crea (o reutiliza) y lo deja en la lista; «pedir» lo pone en la lista, con cantidad opcional (sin ella se mantiene la recordada); «cantidad» cambia la recordada sin tocar si hay (0 = ninguna); «borrar» lo quita del catálogo: desaparece también de Stock › Hogar y no se puede deshacer (para volver, se crea otra vez). «Hay / no hay» va en anadir_stock y quitar_stock; la comida se borra con borrar_alimento. Propón primero y llama solo tras el sí.',
      inputSchema: z.object({
        accion: z.enum(['crear', 'pedir', 'cantidad', 'borrar']),
        nombre: z.string().trim().min(1).max(80),
        unidad: z.enum(HOUSEHOLD_UNITS.map((unit) => unit.key) as [string, ...string[]]).optional().describe('Solo al crear'),
        tienda: z.enum(['mercadona', 'otra']).optional().describe('Solo al crear'),
        producto_mercadona: z.string().regex(/^[0-9]{1,10}$/).optional().describe('Id de buscar_mercadona con ámbito household; solo al crear'),
        cantidad: z.number().min(0).max(10000).optional().describe('Cuánto comprar, en su unidad'),
        confirmado: confirmed,
      }),
      annotations: { ...WRITE, destructiveHint: true },
    },
    ({ accion, nombre, unidad, tienda, producto_mercadona, cantidad }) =>
      answer('producto_de_casa', (owner) => householdItem(owner, { accion, nombre, unidad, tienda, producto_mercadona, cantidad })),
  )
  server.registerTool(
    'ajustar_compra',
    {
      title: 'Ajustar la lista de la compra',
      description:
        'Como en la pantalla «Compra»: «quitar_extra» quita lo añadido a mano de un alimento (lo que pide el plan se queda); «esta_vez_no» lo saca de la lista de esa semana y «volver_a_pedir» lo devuelve; «usar_equivalente» / «no_usar_equivalente» aceptan o rechazan el equivalente que hay en casa (solo si la lista lo propone). Los nombres y semanas salen de lista_de_la_compra; si el alimento está en varias semanas, pasa «semana». Propón primero y llama solo tras el sí.',
      inputSchema: z.object({
        accion: z.enum(['quitar_extra', 'esta_vez_no', 'volver_a_pedir', 'usar_equivalente', 'no_usar_equivalente']),
        alimento: z.string().min(2).max(80),
        semana: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Lunes de la semana de compra'),
        confirmado: confirmed,
      }),
      annotations: WRITE,
    },
    ({ accion, alimento, semana }) => answer('ajustar_compra', (owner, { today, now }) => adjustShopping(owner, { accion, alimento, semana }, today, { now })),
  )
  server.registerTool(
    'margen_compra',
    {
      title: 'Margen de la compra',
      description:
        'Cambia el margen de compra de toda la casa (0 a 20 %), como en Ajustes. La respuesta dice el de antes. Propón primero y llama solo tras el sí.',
      inputSchema: z.object({ porcentaje: z.number().int().min(0).max(20), confirmado: confirmed }),
      annotations: { ...WRITE, idempotentHint: true },
    },
    ({ porcentaje }) => answer('margen_compra', (owner) => setMargin(owner, porcentaje)),
  )
}
