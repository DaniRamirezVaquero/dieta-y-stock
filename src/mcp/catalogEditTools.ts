import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod'
import { mainKind, place, unit } from './catalogTools'
import type { Owner } from './shared'
import { deleteFoodTool, editFoodTool, readFoodTool, REMOVABLE, USAGE_NAMES } from './tools/foodEdit'

// Issue 474: consultar la ficha (lectura, también con el token de lectura) y editar o borrar (escritura confirmada).

type Answer = (
  tool: string,
  read: (owner: Owner, moment: { now: Date; today: string }) => Promise<unknown>,
) => Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }>

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }

const foodName = z.string().trim().min(1).max(80).describe('Nombre del alimento en el catálogo')
const productId = z.string().regex(/^[0-9]{1,10}$/)
const grams = z.number().positive().max(5000)
const unitName = z.string().trim().min(1).max(30)
const macro = z.number().min(0).max(100).optional()

export function registerCatalogReadTools(server: McpServer, { answer }: { answer: Answer }) {
  server.registerTool(
    'ver_alimento',
    {
      title: 'Ver la ficha de un alimento',
      description:
        'La ficha real de un alimento del catálogo: todos los campos que se pueden editar (mismos nombres y valores que crear_alimento), unidades con sus gramos, producto de Mercadona preferido y los que también sirven, equivalentes, y si_se_borra: qué se perdería, qué lo impide y la clave de ese estado. Consúltala antes de editar_alimento o borrar_alimento.',
      inputSchema: z.object({ alimento: foodName }),
      annotations: READ_ONLY,
    },
    (input) => answer('ver_alimento', (owner) => readFoodTool(owner, input)),
  )
}

export function registerCatalogEditTools(server: McpServer, { answer, confirmed }: { answer: Answer; confirmed: z.ZodLiteral<true> }) {
  server.registerTool(
    'editar_alimento',
    {
      title: 'Editar un alimento del catálogo',
      description:
        'Cambia la ficha de un alimento existente. Solo se toca lo que se pasa; para vaciar un campo opcional, ponlo en «quitar» (nunca a la vez con valor). Primero consulta ver_alimento, propón «antes → después» de cada cambio y llama solo tras el sí. Para renombrar, enseña «nombre viejo → nombre nuevo»: stock, platos, dietas y opciones siguen enlazados; si el nombre ya existe no se cambia. Nunca inventes macros. Las unidades se añaden, cambian o quitan una a una; quitar una que usa un plato, dieta u opción se bloquea. «Se pesa» en vez de «por unidades» necesita además quitar unidad_racion. Producto de Mercadona: busca con buscar_mercadona y enseña la foto; cambiarlo no cambia el formato de compra salvo usar_formato_mercadona. Al unir equivalentes («lo mismo en otra forma»), nombra en la propuesta a todos los que quedan juntos (los equivalentes de los dos). Lo ya confirmado no se recalcula.',
      inputSchema: z.object({
        alimento: foodName,
        nombre_nuevo: z.string().trim().min(1).max(80).optional(),
        categoria: z.enum(['proteina', 'hidrato', 'otro']).optional(),
        kcal: z.number().min(0).max(900).optional().describe('Kcal por 100 g'),
        proteina_g: macro,
        hidratos_g: macro,
        grasa_g: macro,
        tienda: z.enum(['fruteria', 'carniceria', 'mercadona', 'otra']).optional(),
        sitio: place.optional().describe('Sitio habitual'),
        basico_despensa: z.boolean().optional(),
        conservacion: z.enum(['se_congela', 'se_conserva', 'semanal']).optional(),
        como_se_gasta: z.enum(USAGE_NAMES).optional(),
        es_envase_que_se_abre: z.boolean().optional(),
        lleva_alcohol: z.boolean().optional(),
        unidad_racion: unit.optional(),
        paso_racion_g: z.number().positive().max(500).optional(),
        unidad_compra: unit.optional(),
        paso_compra_g: z.number().positive().max(5000).optional(),
        unidad_interior: unit.optional(),
        dias_abierto: z.number().int().min(1).max(365).optional().describe('En «hay o no hay», cuánto dura en casa'),
        necesita_descongelar: z.boolean().optional(),
        rendimiento_descongelar_pct: z.number().min(10).max(100).optional(),
        sitio_al_abrir: place.optional(),
        reposicion: z
          .object({ cuando_queden: z.number().int().min(0).max(99), pedir: z.number().int().min(1).max(99) })
          .optional(),
        maximo_racion_g: z.number().positive().max(2000).optional(),
        tipo_principal: mainKind.optional(),
        unidades: z
          .array(
            z.discriminatedUnion('accion', [
              z.object({ accion: z.literal('anadir'), nombre: unitName, gramos: grams }),
              z.object({ accion: z.literal('cambiar'), nombre: unitName, gramos: grams.optional(), nombre_nuevo: unitName.optional() }),
              z.object({ accion: z.literal('quitar'), nombre: unitName }),
            ]),
          )
          .max(12)
          .optional(),
        quitar: z.array(z.enum(REMOVABLE)).max(REMOVABLE.length).optional().describe('Campos opcionales a vaciar'),
        mercadona_producto_id: productId.optional().describe('Nuevo producto preferido, tras ver su foto'),
        usar_formato_mercadona: z.boolean().optional(),
        vincular_aunque_ya_vinculado: z.boolean().optional(),
        tambien_sirven_anadir: z.array(productId).max(10).optional(),
        tambien_sirven_quitar: z.array(productId).max(10).optional(),
        equivalente_unir: foodName.optional().describe('Otro alimento que es lo mismo en otra forma'),
        equivalente_salir: z.boolean().optional(),
        confirmado: confirmed,
      }),
      annotations: WRITE,
    },
    ({ confirmado: _confirmed, ...input }) => answer('editar_alimento', (owner, { now }) => editFoodTool(owner, input, now)),
  )
  server.registerTool(
    'borrar_alimento',
    {
      title: 'Borrar un alimento del catálogo',
      description:
        'Borra un alimento y no se puede deshacer. Antes llama a ver_alimento y di a la persona todo lo que se pierde (si_se_borra.se_pierde); si algo lo impide (bloqueado_por), dilo: no hay forma de forzarlo. Solo tras el sí a eso exacto, llama con la clave. Si entre medias ha cambiado, no borra: devuelve el estado nuevo y hay que volver a preguntar.',
      inputSchema: z.object({
        alimento: foodName,
        clave: z.string().min(1).max(64).describe('si_se_borra.clave de ver_alimento'),
        confirmado: confirmed,
      }),
      annotations: { ...WRITE, destructiveHint: true },
    },
    ({ alimento, clave }) => answer('borrar_alimento', (owner, { now }) => deleteFoodTool(owner, { alimento, clave }, now)),
  )
}
