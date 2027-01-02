import type { McpServer } from '@modelcontextprotocol/server'
import type { MealType } from '@/lib/dietLabels'
import * as z from 'zod'
import { mainKind, place, unit } from './catalogTools'
import type { Owner } from './shared'
import { BASIS_FROM, deleteDishTool, editDishTool, INGREDIENT_REMOVABLE, readDishTool, ROLE_FROM, type IngredientChange } from './tools/dishEdit'
import { deleteFoodTool, editFoodTool, readFoodTool, REMOVABLE, USAGE_NAMES } from './tools/foodEdit'
import { deleteOwnOptionTool, editOwnOptionTool, readOwnOptionTool } from './tools/ownOptionEdit'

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
const dishName = z.string().trim().min(1).max(80).describe('Nombre del plato en la biblioteca')
const optionName = z.string().trim().min(1).max(120).describe('Nombre de la opción propia')
const mealChoice = z.enum(['desayuno', 'media_manana', 'almuerzo', 'merienda', 'cena'])
const key = z.string().min(1).max(64)

const ingredientFields = {
  cantidad: z.number().positive().max(9999).optional().describe('Periféricos y básicos; en gramos o en la unidad'),
  unidad: unitName.optional(),
  base: z.enum(['por_racion', 'por_tanda']).optional(),
  cuenta_kcal: z.boolean().optional(),
  porcentaje: z.number().min(1).max(100).optional().describe('Reparto entre principales del mismo papel'),
  minimo_racion_g: z.number().positive().max(2000).optional(),
  maximo_racion_g: z.number().positive().max(2000).optional(),
  nota_corte: z.string().trim().max(40).optional(),
}
const role = z.enum(['proteina_principal', 'hidrato_principal', 'periferico', 'basico_despensa'])

type IngredientArgs = { rol?: z.infer<typeof role>; base?: 'por_racion' | 'por_tanda' }
const ingredient = <T extends IngredientArgs>({ rol, base, ...rest }: T) => ({
  ...rest,
  ...(rol ? { rol: ROLE_FROM[rol] } : {}),
  ...(base ? { base: BASIS_FROM[base] } : {}),
})

export function registerCatalogReadTools(server: McpServer, { answer, meals }: { answer: Answer; meals: Record<string, MealType> }) {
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
  server.registerTool(
    'ver_plato',
    {
      title: 'Ver un plato de la biblioteca',
      description:
        'El plato real: ingredientes (papel, cantidad, unidad, base, porcentaje, rango y corte), pasos, tandas, días en nevera, proporción fija, y si_se_borra: qué se perdería, qué lo impide y la clave de ese estado. Consúltalo antes de editar_plato o borrar_plato.',
      inputSchema: z.object({ plato: dishName }),
      annotations: READ_ONLY,
    },
    (input) => answer('ver_plato', (owner) => readDishTool(owner, input)),
  )
  server.registerTool(
    'ver_opcion_propia',
    {
      title: 'Ver una opción propia',
      description:
        'La opción propia real: comida, descripción, elementos, marca de cena ligera, y si_se_borra: qué se perdería, qué lo impide y la clave de ese estado. Si el nombre está en varias comidas, di la comida. Consúltala antes de editar_opcion_propia o borrar_opcion_propia.',
      inputSchema: z.object({ opcion: optionName, comida: mealChoice.optional() }),
      annotations: READ_ONLY,
    },
    ({ opcion, comida }) =>
      answer('ver_opcion_propia', (owner) => readOwnOptionTool(owner, { opcion, comida: comida && meals[comida] })),
  )
}


export function registerCatalogEditTools(server: McpServer, {
    answer,
    confirmed,
    meals,
  }: { answer: Answer; confirmed: z.ZodLiteral<true>; meals: Record<string, MealType> },) {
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
  server.registerTool(
    'editar_plato',
    {
      title: 'Editar un plato de la biblioteca',
      description:
        'Cambia un plato existente. Solo se toca lo que se pasa: los ingredientes se añaden, cambian (por su alimento) o quitan, y el resto y su orden se conservan; «pasos» sustituye la lista entera. Principales sin cantidad fija; si varias comparten papel sus porcentajes suman 100 (dilos todos, no se reparte solo). Primero consulta ver_plato, propón «antes → después» avisando de que cambia en las dietas vigentes y futuras, no en las terminadas, y llama solo tras el sí. Para renombrar, enseña «nombre viejo → nombre nuevo»; si ya existe no se cambia. Lo ya confirmado no se recalcula.',
      inputSchema: z.object({
        plato: dishName,
        nombre_nuevo: z.string().trim().min(1).max(80).optional(),
        admite_tandas: z.boolean().optional(),
        dias_nevera: z.number().int().min(1).max(14).optional(),
        proporcion_fija: z
          .object({
            gramos_referencia: z.number().positive().max(2000),
            racion_min_g: z.number().positive().max(2000).optional(),
            racion_max_g: z.number().positive().max(2000).optional(),
          })
          .optional(),
        quitar_proporcion_fija: z.boolean().optional(),
        quitar_limites_racion: z.array(z.enum(['minimo', 'maximo'])).max(2).optional().describe('Quita un tope de la ración en proporción fija'),
        pasos: z.array(z.string().trim().min(1).max(200)).max(8).optional(),
        ingredientes_anadir: z.array(z.object({ alimento: foodName, rol: role, ...ingredientFields })).max(30).optional(),
        ingredientes_cambiar: z
          .array(
            z.object({
              alimento: foodName.describe('Ingrediente del plato que se cambia'),
              otro_alimento: foodName.optional().describe('Alimento por el que se sustituye'),
              rol: role.optional(),
              ...ingredientFields,
              quitar: z.array(z.enum(INGREDIENT_REMOVABLE)).max(INGREDIENT_REMOVABLE.length).optional(),
            }),
          )
          .max(30)
          .optional(),
        ingredientes_quitar: z.array(foodName).max(30).optional(),
        confirmado: confirmed,
      }),
      annotations: WRITE,
    },
    ({ confirmado: _confirmed, ingredientes_anadir, ingredientes_cambiar, ...input }) =>
      answer('editar_plato', (owner, { now }) =>
        editDishTool(
          owner,
          {
            ...input,
            ingredientes_anadir: ingredientes_anadir?.map((item) => ({ ...ingredient(item), rol: ROLE_FROM[item.rol] })),
            ingredientes_cambiar: ingredientes_cambiar?.map((item) => ingredient(item) as IngredientChange),
          },
          now,
        ),
      ),
  )
  server.registerTool(
    'borrar_plato',
    {
      title: 'Borrar un plato de la biblioteca',
      description:
        'Borra un plato y no se puede deshacer. Antes llama a ver_plato y di a la persona todo lo que se pierde (si_se_borra.se_pierde); si algo lo impide (bloqueado_por), dilo: no hay forma de forzarlo. Solo tras el sí a eso exacto, llama con la clave. Si entre medias ha cambiado, no borra: devuelve el estado nuevo y hay que volver a preguntar.',
      inputSchema: z.object({ plato: dishName, clave: key.describe('si_se_borra.clave de ver_plato'), confirmado: confirmed }),
      annotations: { ...WRITE, destructiveHint: true },
    },
    ({ plato, clave }) => answer('borrar_plato', (owner, { now }) => deleteDishTool(owner, { plato, clave }, now)),
  )
  server.registerTool(
    'editar_opcion_propia',
    {
      title: 'Editar una opción propia',
      description:
        'Cambia una opción propia (la comida no cambia). Solo se toca lo que se pasa: los elementos se añaden, cambian o quitan uno a uno. En almuerzo y cena no entran alimentos sueltos nuevos y sigue haciendo falta proteína e hidrato principales. Primero consulta ver_opcion_propia, propón «antes → después» avisando de que cambia en las dietas vigentes y futuras, no en las terminadas, y llama solo tras el sí. Para renombrar, enseña «nombre viejo → nombre nuevo»; si ya existe en esa comida no se cambia.',
      inputSchema: z.object({
        opcion: optionName,
        comida: mealChoice.optional().describe('Para saber cuál es si el nombre está en varias'),
        nombre_nuevo: z.string().trim().min(1).max(120).optional(),
        descripcion: z.string().trim().min(1).max(500).optional(),
        quitar_descripcion: z.boolean().optional(),
        sirve_cena_ligera: z.boolean().optional().describe('Solo opciones de cena'),
        elementos_anadir: z
          .array(
            z.union([
              z.object({ plato: dishName }),
              z.object({ alimento: foodName, cantidad: z.number().positive().max(9999), unidad: unitName.optional() }),
            ]),
          )
          .max(12)
          .optional(),
        elementos_cambiar: z
          .array(
            z.object({
              alimento: foodName,
              cantidad: z.number().positive().max(9999).optional(),
              unidad: unitName.optional(),
              quitar: z.array(z.enum(['cantidad', 'unidad'])).max(2).optional(),
            }),
          )
          .max(12)
          .optional(),
        elementos_quitar: z
          .array(z.union([z.object({ plato: dishName }), z.object({ alimento: foodName })]))
          .max(12)
          .optional(),
        confirmado: confirmed,
      }),
      annotations: WRITE,
    },
    ({ confirmado: _confirmed, comida, ...input }) =>
      answer('editar_opcion_propia', (owner, { now }) =>
        editOwnOptionTool(owner, { ...input, comida: comida && meals[comida] }, now),
      ),
  )
  server.registerTool(
    'borrar_opcion_propia',
    {
      title: 'Borrar una opción propia',
      description:
        'Borra una opción propia: sale de la dieta vigente y las futuras y se quitan las elecciones de días futuros que la usan; lo ya comido no cambia. Antes llama a ver_opcion_propia y di a la persona todo lo que se pierde; si algo lo impide, dilo: no se puede forzar. Solo tras el sí a eso exacto, llama con la clave. Si entre medias ha cambiado, no borra: devuelve el estado nuevo y hay que volver a preguntar.',
      inputSchema: z.object({
        opcion: optionName,
        comida: mealChoice.optional(),
        clave: key.describe('si_se_borra.clave de ver_opcion_propia'),
        confirmado: confirmed,
      }),
      annotations: { ...WRITE, destructiveHint: true },
    },
    ({ opcion, comida, clave }) =>
      answer('borrar_opcion_propia', (owner, { now }) =>
        deleteOwnOptionTool(owner, { opcion, comida: comida && meals[comida], clave }, now),
      ),
  )
}
