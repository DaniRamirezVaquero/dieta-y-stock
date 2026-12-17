import type { Catalog } from '@/lib/dietImport'
import { DIET_FILE_VERSION } from '@/lib/dietSchema'
import { GENERIC_FOODS, GENERIC_UNITS, type GenericGroup } from '@/lib/genericFoods'
import { formatNumber } from '@/lib/nutrition'

const NEW_DISH_FRIDGE_DAYS = 3

// «Fruta (pieza), Frutos secos (puñado)…»: los genéricos de grupo (el pan de las tostadas tiene su propia frase).
const GENERIC_LIST = (Object.keys(GENERIC_FOODS) as GenericGroup[])
  .filter((group) => group !== 'toastBread')
  .map((group) => `${GENERIC_FOODS[group]} (${GENERIC_UNITS[group].name})`)
  .join(', ')

// Plantilla que la IA debe rellenar; tiene que pasar el esquema de dietSchema.
export const TEMPLATE = {
  version: DIET_FILE_VERSION,
  nombre: 'Dieta de noviembre',
  semanas: 2,
  comidas: [
    {
      comida: 'desayuno',
      semana: null,
      dia: null,
      libre: false,
      opciones: [
        {
          nombre: 'Tostada con tomate y yogur',
          texto: '1 tostada de pan integral con tomate a gusto y un yogur natural o griego',
          elementos: [
            { alimento: 'Pan integral', cantidad: 1, unidad: 'tostada' },
            { alimento: 'Tomate', cantidad: null, unidad: null },
            {
              alimento: 'Yogur natural',
              cantidad: 1,
              unidad: 'ud',
              alternativas: [{ alimento: 'Yogur griego natural', cantidad: 1, unidad: 'ud' }],
            },
          ],
        },
      ],
    },
    {
      comida: 'almuerzo',
      semana: 1,
      dia: 'lunes',
      libre: false,
      opciones: [
        { nombre: 'Lentejas con verduras', texto: null, elementos: [{ plato: 'Lentejas con verduras y pollo' }] },
        {
          nombre: 'Crema de calabacín',
          texto: 'o crema de calabacín con pollo',
          elementos: [{ plato: 'Crema de calabacín con pollo' }, { alimento: 'Manzana', cantidad: 1, unidad: 'ud' }],
        },
      ],
    },
    { comida: 'cena', semana: 1, dia: 'sabado', libre: true, opciones: [] },
    // «El lunes de la semana 2, igual que el de la 1».
    { comida: 'almuerzo', semana: 2, dia: 'lunes', repite: { semana: 1, dia: 'lunes' }, opciones: [] },
  ],
  platos_nuevos: [
    {
      nombre: 'Crema de calabacín con pollo',
      apto_tanda: true,
      dias_nevera: NEW_DISH_FRIDGE_DAYS,
      pasos: [
        'Dora el pollo troceado con un poco de aceite.',
        'Añade el calabacín y la cebolla picados y sofríe unos minutos.',
        'Cubre con agua, echa la patata y cuece hasta que esté tierna.',
        'Tritura hasta que quede cremoso y rectifica de sal.',
      ],
      ingredientes: [
        { alimento: 'Pechuga de pollo', papel: 'proteina_principal', racion_min_g: 100, racion_max_g: 180, corte: 'en dados' },
        { alimento: 'Patata', papel: 'hidrato_principal', racion_min_g: 150, racion_max_g: 250 },
        { alimento: 'Calabacín', papel: 'periferico', cantidad: 150, unidad: null, base: 'racion' },
        { alimento: 'Cebolla', papel: 'periferico', cantidad: 1, unidad: 'ud', base: 'tanda' },
        { alimento: 'Aceite de oliva virgen extra', papel: 'basico', cantidad: 1, unidad: 'cucharada', cuenta_kcal: true },
        { alimento: 'Sal', papel: 'basico' },
      ],
    },
    {
      nombre: 'Revuelto de espárragos con huevo y gambas',
      apto_tanda: false,
      dias_nevera: 1,
      pasos: [
        'Saltea los espárragos troceados en una sartén con un poco de aceite.',
        'Añade las gambas peladas y saltea un minuto.',
        'Echa los huevos batidos y remueve hasta que cuajen.',
      ],
      ingredientes: [
        { alimento: 'Huevo', papel: 'proteina_principal', porcentaje: 40, racion_min_g: 50, racion_max_g: 120 },
        { alimento: 'Gambas peladas', papel: 'proteina_principal', porcentaje: 60, racion_min_g: 80, racion_max_g: 150 },
        { alimento: 'Espárragos verdes', papel: 'periferico', cantidad: 150, unidad: null, base: 'racion' },
      ],
    },
  ],
  alimentos_nuevos: [
    {
      nombre: 'Curry en polvo',
      tipo: 'otro',
      kcal: 325,
      proteina: 14,
      hidratos: 40,
      grasa: 14,
      tienda: 'mercadona',
      ubicacion: 'despensa',
      basico: true,
      conservacion: 'aguanta',
      unidades: [],
    },
  ],
  unidades_nuevas: [
    { alimento: 'Pan integral', nombre: 'tostada', gramos: 30 },
    { alimento: 'Yogur natural', nombre: 'ud', gramos: 125 },
    { alimento: 'Yogur griego natural', nombre: 'ud', gramos: 125 },
  ],
}

const RULES = [
  '`comida`: desayuno, media_manana, almuerzo, merienda o cena.',
  'Si una comida tiene las mismas opciones todos los días (lo normal en desayuno, media mañana y merienda), pon un solo bloque con `semana` y `dia` a null.',
  'Almuerzos y cenas por día: un bloque por `semana` (1 a N) y `dia` (lunes…domingo). `semanas`: el número de semanas distintas que trae la dieta (de 1 a 4); si todas las semanas son iguales, 1 y todos los bloques con `semana` 1.',
  'Las alternativas de **plato** de un almuerzo o una cena («lentejas o salmón con patatas») son opciones distintas del mismo bloque, en el orden de la dieta.',
  'Una comida libre lleva `libre: true` y `opciones: []`.',
  'El plato principal de un almuerzo o una cena es un elemento con `plato`, sin cantidad. Lo fijo que acompaña (fruta, pan, yogur) y lo de los desayunos y meriendas son elementos con `alimento`, `cantidad` y `unidad`.',
  'Copia las cantidades de la dieta. Unidad casera → `unidad` con el nombre de una unidad de ese alimento de la lista de abajo; si no está, añádela en `unidades_nuevas` con sus gramos estimados. Gramos → `unidad` null. Rangos («1-2») → el menor. Sin cantidad o «a gusto» → `cantidad` null.',
  '`texto`: la frase original de la dieta para esa opción.',
  'Usa exactamente los nombres de la lista de alimentos y de platos de abajo.',
  'Un plato que no esté en la lista → `platos_nuevos` con su receta: una `proteina_principal` y un `hidrato_principal` si los tiene (sin cantidad: la app la calcula), los periféricos con cantidad por ración (`base: racion`) o por tanda (`base: tanda`), y los básicos (aceite, sal, ajo, especias) con `papel: basico`. Los periféricos con cantidad cuentan en kcal por defecto (`cuenta_kcal` es `true` si no lo pones; pon `false` solo en sal, especias, ajo y hierbas, que no aportan). El aceite de oliva: `cuenta_kcal: true`, 1 cucharada por ración. `apto_tanda: true` en guisos, legumbres, cremas y sopas; `dias_nevera`: 3. Incluye `pasos`: de 3 a 6 frases cortas en imperativo para cocinarlo en casa (sin cantidades: la app las calcula).',
  'Si un plato tiene varias fuentes principales de proteína (o de hidrato), ponlas todas como principales y da a cada una `porcentaje`: la parte de la proteína (o del hidrato) del plato que aporta, según lo que sea coherente en esa receta (p. ej. revuelto de huevo y gambas: huevo 40, gambas 60). Los porcentajes de cada tipo suman 100. Con una sola principal no hace falta.',
  'Para la `proteina_principal` y el `hidrato_principal` añade `racion_min_g` y `racion_max_g`: lo que comería un adulto en una ración normal de ese plato, en gramos en crudo (legumbres, arroz y pasta en seco). No los pongas en periféricos ni en básicos.',
  '`corte` (opcional, en cualquier ingrediente de un plato nuevo): cómo se corta o prepara ese alimento en ese plato, en minúsculas y como mucho 40 caracteres («en filetes», «en tiras», «en dados», «picada», «entero», «laminado»). Ponlo solo si la dieta o los pasos de la receta lo dicen ("filetes de pollo", "cortar el pollo en dados"); si no lo dicen, no pongas `corte`. Nunca lo adivines.',
  'Si una frase ofrece alternativas con «o» para el plato principal de un almuerzo o una cena («pollo asado o paella»), cada alternativa es una opción distinta del mismo bloque. Si el «o» está **dentro de un elemento** («yogur natural o griego», «queso fresco o requesón»), es un solo elemento: el primero va en `alimento` (o `plato`) y los demás en `alternativas`, cada uno con su cantidad y su unidad. No crees opciones nuevas por eso ni te quedes solo con el primero. Un elemento admite como mucho 4 `alternativas` (si hay más y no son de un mismo grupo, haz una opción por cada una) y todas son del mismo tipo: o todas `alimento` o todas `plato`.',
  'Respeta el tipo exacto de alimento («Pan integral», «Pan de centeno» de la lista) aunque la unidad casera no exista en ese alimento (decláralo en `unidades_nuevas`); nunca cambies a otro alimento porque ya tenga esa unidad.',
  'No pongas la bebida del desayuno (café, té, infusión, «+ bebida», vaso o taza de leche o de bebida vegetal para beber): la app añade sola el café con leche. Sí pon la leche o la bebida vegetal cuando es ingrediente de una receta («tortilla con bebida de avena»). Ninguna opción se queda sin elementos: si una opción de desayuno es solo la bebida, pon un único elemento «Café» con `cantidad` null. Fuera del desayuno, las bebidas sin calorías llevan `cantidad` null.',
  'Desglosa lo que la dieta desglosa: «1 yema y 2 claras» es Huevo 1 ud + Claras de huevo 2 claras (unidad nueva si hace falta), no 3 huevos.',
  'El plato contiene el alimento que lo nombra (el falafel de «Falafel con salsa de yogur» es siempre un ingrediente); si es la fuente de proteína o de hidrato del plato, va como principal. Un plato puede quedarse sin proteína principal si de verdad no la tiene: la app lo compensa con el batido y con las demás comidas, así que no la inventes.',
  'Un plato es una sola receta que se cocina en casa. Si la frase une una receta con algo que se compra hecho («puré de calabacín con hamburguesa de espinacas», «crema con pan de semillas»), no los juntes en un plato combinado: el plato es la receta («puré de calabacín») y lo comprado es otro elemento de la misma opción, con `alimento`, `cantidad` y `unidad` (la hamburguesa, 1 ud). Lo que se cocina en casa (albóndigas, croquetas caseras) sí es un plato. Si no puedes saber si algo se compra hecho, considéralo casero.',
  'Los periféricos de ensalada y verdura llevan gramos por ración realistas (lechuga 50–80 g, no «1 ud» de una lechuga entera) o cantidad por tanda si se cocinan para varios días.',
  'Un alimento que no esté en la lista → `alimentos_nuevos` con macros por 100 g en crudo (tablas BEDCA), `tipo` (proteina, hidrato u otro), `tienda` (fruteria, carniceria, mercadona u otra) y `ubicacion` (despensa, nevera o congelador).',
  '`conservacion` de cada alimento nuevo: `semanal` si es fresco que no aguanta ni se congela bien (hojas verdes, fruta fresca blanda, lácteos frescos que caducan pronto), `aguanta` si no se congela pero dura semanas (yogures, quesos curados, huevos), `se_congela` para lo demás (carne, pescado, pan).',
  '`tipo_principal` de cada alimento nuevo que pueda ser proteína o hidrato principal de un plato: `magra` (pollo, pavo, pescado blanco, marisco, ternera y cerdo magros), `grasa` (salmón, sardina, carne picada, hamburguesa, kebab, entrecot, salchichas, secreto), `conserva` (latas, ahumados, boquerones), `huevo`, `claras`, `embutido`, `lacteo` (yogures, cottage, queso fresco), `queso_graso`, `con_hueso`; hidratos: `seco` (pasta, arroz, quinoa, legumbre en seco), `tuberculo` (patata, boniato, ñoquis), `pan`. Si no es principal, omítelo.',
  `Genéricos. Si la dieta **nombra** un alimento concreto («piña con yogur», «batido de plátano»), usa ese. Si dice un **grupo** («fruta de temporada», «frutos secos», «semillas», «ensalada verde», «fruta congelada») o deja elegir libremente dentro de él («nueces o almendras», «plátano u otra fruta», «fruta: manzana, pera, kiwi…»), pon **un solo elemento** con el genérico: ${GENERIC_LIST}; sin \`alternativas\` y sin una opción por cada uno. Esto manda sobre la regla de las alternativas «o». Para el pan de las tostadas usa «Pan integral» si la dieta no nombra un solo pan distinto. Yogures, quesos, carnes, pescados, verduras de receta, pasta y arroz se quedan concretos.`,
  'Las demás listas de opciones de una comida (desayunos o meriendas distintos) no se juntan: cada una es una opción del bloque (como mucho 20).',
  'El limón (zumo o rodajas) es un básico: en una receta lleva `papel: basico` y nunca cantidad.',
  'Si la dieta dice que un día repite otro («el sábado, igual que el de la semana 1», «el fin de semana como la semana anterior», «el martes igual que el lunes», «la semana 3 es la 1»), pon un bloque por cada comida de ese día con su `semana` y `dia`, `opciones: []` y `repite`, con la `semana` y el `dia` del día original de la misma comida; la app copia sus opciones. No inventes días que la dieta no tenga ni repita: si la semana 2 trae solo de lunes a viernes y no dice nada del fin de semana, no pongas sábado ni domingo.',
  'No inventes comidas ni platos que no estén en la dieta y no añadas batidos de proteína.',
]

// Los dos bloques finales del prompt (alimentos y platos que ya tiene la casa); los reutilizan los prompts de trozo.
export function catalogLines(catalog: Catalog): { foods: string; dishes: string } {
  const foods = [...catalog.foods]
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
    .map((item) => {
      const units = item.units.map((unit) => `${unit.name} (${formatNumber(unit.grams)} g)`).join(', ')
      return units ? `- ${item.name}: ${units}` : `- ${item.name}`
    })
  const dishes = [...catalog.dishes].sort((a, b) => a.name.localeCompare(b.name, 'es')).map((item) => `- ${item.name}`)
  return {
    foods: ['Alimentos que ya tengo (nombre: unidades):', ...(foods.length > 0 ? foods : ['(ninguno todavía)'])].join('\n'),
    dishes: ['Platos que ya tengo:', ...(dishes.length > 0 ? dishes : ['(ninguno todavía)'])].join('\n'),
  }
}

export function buildDietPrompt(catalog: Catalog): string {
  const lines = catalogLines(catalog)
  return [
    'Te paso la dieta de mi nutricionista (PDF o Word). Conviértela en un JSON con exactamente esta estructura. Responde solo con el JSON, sin explicaciones ni bloques de código.',
    JSON.stringify(TEMPLATE, null, 2),
    'Reglas:',
    RULES.map((rule, index) => `${index + 1}. ${rule}`).join('\n'),
    lines.foods,
    lines.dishes,
  ].join('\n\n')
}
