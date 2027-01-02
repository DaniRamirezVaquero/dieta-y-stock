import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod'
import type { MealType } from '@/lib/dietLabels'
import type { Owner } from './shared'
import {
  createDishTool,
  createFoodTool,
  createOwnOptionTool,
  searchMercadonaTool,
  MERCADONA_SEARCH_MAX,
} from './tools/catalogWrite'
import { assignOwnOption } from './tools/planWrite'
import { withResync } from './tools/planResync'

// Issue 285: buscar en Mercadona (lectura, también con el token de lectura) y crear alimento/plato/opción propia y
// asignarla (escritura, cada una con su confirmación). Herramientas separadas: ninguna crea y asigna en una llamada.

type Answer = (
  tool: string,
  read: (owner: Owner, moment: { now: Date; today: string }) => Promise<unknown>,
) => Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }>

type Shared = {
  answer: Answer
  mealDay: (owner: Owner, now: Date) => Promise<{ now: Date }>
  meals: Record<string, MealType>
  confirmed: z.ZodLiteral<true>
  date: (what: string) => z.ZodOptional<z.ZodString>
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }

export function registerMercadonaSearchTool(server: McpServer, { answer }: Pick<Shared, 'answer'>) {
  server.registerTool(
    'buscar_mercadona',
    {
      title: 'Buscar productos de Mercadona',
      description:
        'Busca en la copia del surtido de Mercadona que ya usa la app y devuelve como máximo 5 candidatos con id, nombre, envase/formato y foto (thumbnail_url) siempre que la fuente la tenga. El ámbito decide qué se busca: «food» (por defecto) solo comida y bebida, para crear alimentos o platos; «household» solo productos de casa (papel higiénico, detergente, toallitas, lavaparabrisas…), para la lista de la compra; «all» todo, cuando no se sabe si es comida o casa. Sin ámbito de casa, un producto de casa nunca aparece. Mira la foto junto al nombre y el formato y enséñasela a la persona antes de proponer vincular un producto o añadirlo a la lista: muchos no se reconocen por el nombre. Si un candidato viene sin imagen (con_imagen: false), dilo y no vincules a ciegas. La copia no tiene precio ni macros: no los prometas ni los inventes. Sin resultados devuelve la lista vacía.',
      inputSchema: z.object({
        texto: z.string().trim().min(2).max(80).describe('Qué buscar, p. ej. «hamburguesa de espinacas» o «toallitas bebé»'),
        limite: z.number().int().min(1).max(MERCADONA_SEARCH_MAX).default(MERCADONA_SEARCH_MAX),
        ambito: z
          .enum(['food', 'household', 'all'])
          .default('food')
          .describe('«food» comida (defecto, crear alimentos); «household» solo casa; «all» todo (lista de la compra)'),
      }),
      annotations: READ_ONLY,
    },
    ({ texto, limite, ambito }) => answer('buscar_mercadona', () => searchMercadonaTool({ texto, limite, ambito })),
  )
}

export const unit = z.object({
  nombre: z.string().trim().min(1).max(30),
  gramos: z.number().positive().max(5000).describe('Gramos de una unidad'),
})
export const place = z.enum(['despensa', 'nevera', 'congelador'])
const PLACES = { despensa: 'pantry', nevera: 'fridge', congelador: 'freezer' } as const
const STORES = { fruteria: 'greengrocer', carniceria: 'butcher', mercadona: 'mercadona', otra: 'other' } as const

export const mainKind = z.enum(['magra', 'grasa', 'conserva', 'huevo', 'claras', 'embutido', 'lacteo', 'queso_graso', 'con_hueso', 'seco', 'tuberculo', 'pan'])

export function registerCatalogWriteTools(server: McpServer, { answer, mealDay, meals, confirmed, date }: Shared) {
  server.registerTool(
    'crear_alimento',
    {
      title: 'Crear un alimento del catálogo',
      description:
        'Crea un alimento nuevo en el catálogo de la casa, como en su ficha. Antes de llamar, propón los datos exactos y espera el sí: nombre, categoría, kcal y macros por 100 g (los cuatro; nunca inventados: si no constan de una fuente verificada o de la persona, pregunta), tienda, sitio, si es básico, conservación y cómo se gasta, más lo que aplique (unidad de ración con sus gramos en «por_unidades», envase en «por_envases», días abierto, descongelar, formato de compra…). Si viene de Mercadona, busca antes con buscar_mercadona, enseña la foto con el nombre y el formato, y pasa mercadona_producto_id; con usar_formato_mercadona se pone además su formato de compra (y la unidad interior sellada si es multipack) solo si los gramos constan. Si ya existe un alimento con ese nombre o el producto ya es el preferido de otro, no crea nada y lo dice. Repetir la llamada no duplica.',
      inputSchema: z.object({
        nombre: z.string().trim().min(1).max(80),
        categoria: z.enum(['proteina', 'hidrato', 'otro']),
        kcal: z.number().min(0).max(900).describe('Kcal por 100 g'),
        proteina_g: z.number().min(0).max(100).describe('Proteína por 100 g'),
        hidratos_g: z.number().min(0).max(100).describe('Hidratos por 100 g'),
        grasa_g: z.number().min(0).max(100).describe('Grasa por 100 g'),
        tienda: z.enum(['fruteria', 'carniceria', 'mercadona', 'otra']).describe('Tienda habitual'),
        sitio: place.describe('Sitio habitual'),
        basico_despensa: z.boolean(),
        conservacion: z.enum(['se_congela', 'se_conserva', 'semanal']),
        como_se_gasta: z.enum(['se_pesa', 'por_unidades', 'por_envases', 'hay_o_no_hay']),
        unidad_racion: unit.optional().describe('Obligatoria en «por_unidades»: nombre contable y sus gramos'),
        paso_racion_g: z.number().positive().max(500).optional(),
        unidad_compra: unit.optional().describe('Formato de compra; en «por_envases» es el envase'),
        paso_compra_g: z.number().positive().max(5000).optional().describe('Múltiplo de compra en gramos (al peso)'),
        unidad_interior: unit.optional().describe('Unidad suelta dentro del envase (la lata de un pack)'),
        dias_abierto: z.number().int().min(1).max(365).optional(),
        necesita_descongelar: z.boolean().optional(),
        rendimiento_descongelar_pct: z.number().min(10).max(100).optional().describe('% útil al descongelar'),
        sitio_al_abrir: place.optional(),
        reposicion: z
          .object({ cuando_queden: z.number().int().min(0).max(99), pedir: z.number().int().min(1).max(99) })
          .optional()
          .describe('Solo «por_envases»: con esos envases o menos, la compra pide los indicados'),
        maximo_racion_g: z.number().positive().max(2000).optional().describe('Solo proteínas'),
        tipo_principal: mainKind.optional(),
        unidades_caseras: z.array(unit).max(12).optional(),
        mercadona_producto_id: z.string().regex(/^[0-9]{1,10}$/).optional().describe('Id de buscar_mercadona, tras ver su foto'),
        usar_formato_mercadona: z.boolean().optional().describe('Poner el formato de compra del producto vinculado'),
        vincular_aunque_ya_vinculado: z
          .boolean()
          .optional()
          .describe('Solo tras avisar de que el producto ya es el preferido de otro alimento y que la persona lo acepte'),
        confirmado: confirmed,
      }),
      annotations: WRITE,
    },
    (input) =>
      answer('crear_alimento', (owner) =>
        createFoodTool(owner, {
          nombre: input.nombre,
          categoria: input.categoria === 'proteina' ? 'protein' : input.categoria === 'hidrato' ? 'carb' : 'other',
          kcal: input.kcal,
          proteina_g: input.proteina_g,
          hidratos_g: input.hidratos_g,
          grasa_g: input.grasa_g,
          tienda: STORES[input.tienda],
          sitio: PLACES[input.sitio],
          basico_despensa: input.basico_despensa,
          conservacion:
            input.conservacion === 'se_congela' ? 'freezes' : input.conservacion === 'se_conserva' ? 'keeps' : 'weekly',
          como_se_gasta:
            input.como_se_gasta === 'se_pesa'
              ? 'weighed'
              : input.como_se_gasta === 'por_unidades'
                ? 'units'
                : input.como_se_gasta === 'por_envases'
                  ? 'by_pack'
                  : 'presence',
          unidad_racion: input.unidad_racion,
          paso_racion_g: input.paso_racion_g,
          unidad_compra: input.unidad_compra,
          paso_compra_g: input.paso_compra_g,
          unidad_interior: input.unidad_interior,
          dias_abierto: input.dias_abierto,
          necesita_descongelar: input.necesita_descongelar,
          rendimiento_descongelar_pct: input.rendimiento_descongelar_pct,
          sitio_al_abrir: input.sitio_al_abrir && PLACES[input.sitio_al_abrir],
          reposicion: input.reposicion,
          maximo_racion_g: input.maximo_racion_g,
          tipo_principal: input.tipo_principal,
          unidades_caseras: input.unidades_caseras,
          mercadona_producto_id: input.mercadona_producto_id,
          usar_formato_mercadona: input.usar_formato_mercadona,
          vincular_aunque_ya_vinculado: input.vincular_aunque_ya_vinculado,
        }),
      ),
  )

  server.registerTool(
    'crear_plato',
    {
      title: 'Crear un plato de la biblioteca',
      description:
        'Crea un plato nuevo con su receta. Cada ingrediente debe existir ya en el catálogo (si falta, créalo antes con crear_alimento y su propia confirmación; nunca al vuelo) y no puede repetirse. Principales (proteina_principal/hidrato_principal) sin cantidad fija: la calcula la app, con rango por ración y porcentaje de reparto si varios comparten papel (suman 100). Periféricos con cantidad positiva, unidad casera si la tiene, base por ración o por tanda y si cuentan kcal. Básicos con cantidad opcional. Antes de llamar, propón nombre, tandas, días en nevera e ingredientes exactos y espera el sí. Si ya existe un plato con ese nombre, no crea otro. Crear el plato no lo pone en el plan: para eso, crear_opcion_propia y asignar_opcion_propia.',
      inputSchema: z.object({
        nombre: z.string().trim().min(1).max(80),
        admite_tandas: z.boolean().describe('Si admite cocinar por tandas para varios días'),
        dias_nevera: z.number().int().min(1).max(14),
        proporcion_fija: z
          .object({
            gramos_referencia: z.number().positive().max(2000).describe('Gramos de la única principal en la receta'),
            racion_min_g: z.number().positive().max(2000).optional(),
            racion_max_g: z.number().positive().max(2000).optional(),
          })
          .optional(),
        pasos: z.array(z.string().trim().min(1).max(200)).max(8).optional(),
        ingredientes: z
          .array(
            z.object({
              alimento: z.string().trim().min(1).max(80).describe('Nombre exacto del catálogo'),
              rol: z.enum(['proteina_principal', 'hidrato_principal', 'periferico', 'basico_despensa']),
              cantidad: z.number().positive().max(9999).optional().describe('Periféricos y básicos; en gramos o en la unidad'),
              unidad: z.string().trim().min(1).max(30).optional().describe('Unidad casera del alimento; sin ella, gramos'),
              base: z.enum(['por_racion', 'por_tanda']).optional().describe('Obligatoria en periféricos'),
              cuenta_kcal: z.boolean().optional(),
              porcentaje: z.number().min(1).max(100).optional().describe('Reparto entre principales del mismo papel'),
              minimo_racion_g: z.number().positive().max(2000).optional(),
              maximo_racion_g: z.number().positive().max(2000).optional(),
              nota_corte: z.string().trim().max(40).optional(),
            }),
          )
          .min(1)
          .max(30),
        confirmado: confirmed,
      }),
      annotations: WRITE,
    },
    (input) =>
      answer('crear_plato', (owner) =>
        createDishTool(owner, {
          nombre: input.nombre,
          admite_tandas: input.admite_tandas,
          dias_nevera: input.dias_nevera,
          proporcion_fija: input.proporcion_fija,
          pasos: input.pasos,
          ingredientes: input.ingredientes.map((item) => ({
            alimento: item.alimento,
            rol:
              item.rol === 'proteina_principal'
                ? 'main_protein'
                : item.rol === 'hidrato_principal'
                  ? 'main_carb'
                  : item.rol === 'periferico'
                    ? 'peripheral'
                    : 'staple',
            cantidad: item.cantidad,
            unidad: item.unidad,
            base: item.base === 'por_racion' ? 'serving' : item.base === 'por_tanda' ? 'batch' : undefined,
            cuenta_kcal: item.cuenta_kcal,
            porcentaje: item.porcentaje,
            minimo_racion_g: item.minimo_racion_g,
            maximo_racion_g: item.maximo_racion_g,
            nota_corte: item.nota_corte,
          })),
        }),
      ),
  )

  server.registerTool(
    'crear_opcion_propia',
    {
      title: 'Crear una opción propia de la casa',
      description:
        'Crea una opción propia reutilizable para una comida, compuesta de platos de la biblioteca y, en comidas ligeras, alimentos sueltos con cantidad y base por ración explícitas (sin cantidades inventadas; la cantidad es por persona y escala con la casa). En almuerzo y cena debe haber proteína e hidrato principales entre sus platos y no entran alimentos sueltos: van dentro de un plato. No reescribe la dieta del nutricionista. Antes de llamar, propón nombre, comida y elementos exactos y espera el sí. Si ya hay una propia con ese nombre en esa comida, no crea otra. Crearla no la pone en el plan: para eso, asignar_opcion_propia.',
      inputSchema: z.object({
        nombre: z.string().trim().min(1).max(120),
        comida: z.enum(['desayuno', 'media_manana', 'almuerzo', 'merienda', 'cena']),
        descripcion: z.string().trim().max(500).optional(),
        elementos: z
          .array(
            z.union([
              z.object({ plato: z.string().trim().min(1).max(80) }),
              z.object({
                alimento: z.string().trim().min(1).max(80),
                cantidad: z.number().positive().max(9999).describe('Cantidad por ración, en gramos o en la unidad'),
                unidad: z.string().trim().min(1).max(30).optional(),
                base: z.literal('por_racion'),
              }),
            ]),
          )
          .min(1)
          .max(12),
        sirve_cena_ligera: z.boolean().optional().describe('Solo opciones de cena'),
        confirmado: confirmed,
      }),
      annotations: WRITE,
    },
    (input) =>
      answer('crear_opcion_propia', (owner) =>
        createOwnOptionTool(owner, {
          nombre: input.nombre,
          comida: meals[input.comida],
          descripcion: input.descripcion,
          sirve_cena_ligera: input.sirve_cena_ligera,
          elementos: input.elementos.map((element) =>
            'plato' in element
              ? { plato: element.plato }
              : { alimento: element.alimento, cantidad: element.cantidad, unidad: element.unidad, base: 'serving' as const },
          ),
        }),
      ),
  )

  server.registerTool(
    'asignar_opcion_propia',
    {
      title: 'Asignar una opción propia a una comida del plan',
      description:
        'Pone una opción propia ya creada en una comida concreta de hoy o de las próximas cuatro semanas, con las reglas de cambiar_comida: comida no confirmada, por defecto solo para el dueño del token y «casa» solo si la persona lo dice expresamente. Al asignar se recalculan macros, reservas y lista de la compra (lo sustituido deja de pedirse; si ya estaba comprado no se descompra y se avisa del sobrante). No mueve stock ni descongela. Es reversible reasignando la opción de antes con cambiar_comida. Repetir la misma asignación no duplica nada. Antes de llamar, propón comida, día, opción y para quién, y espera el sí; después comprueba con plan_del_dia y lista_de_la_compra y cuenta el resultado.',
      inputSchema: z.object({
        comida: z.enum(['desayuno', 'media_manana', 'almuerzo', 'merienda', 'cena']),
        fecha: date('Día; por defecto, hoy'),
        opcion: z.string().trim().min(1).max(120).describe('Nombre de la opción propia de esa comida'),
        para: z.enum(['yo', 'casa']).default('yo'),
        confirmado: confirmed,
      }),
      annotations: WRITE,
    },
    ({ comida, fecha, opcion, para }) =>
      answer('asignar_opcion_propia', async (owner, { now }) =>
        withResync(owner, now, assignOwnOption(owner, { comida: meals[comida], fecha, opcion, para }, (await mealDay(owner, now)).now)),
      ),
  )
}
