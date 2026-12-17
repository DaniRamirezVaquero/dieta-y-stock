// Esquemas JSON de Gemini (responseJsonSchema) por tipo de trozo, escritos a mano a partir de
// src/lib/dietSchema.ts. Los campos que admiten null van fuera de `required`: con todos obligatorios
// la salida engorda (~20 k tokens). Sin APIs de Deno: lo importa Vitest.
export const CHUNK_KINDS = ['outline', 'fixed', 'week', 'dishes', 'foods'] as const
export type ChunkKind = (typeof CHUNK_KINDS)[number]

const str = { type: 'string' }
const nstr = { type: ['string', 'null'] }
const nnum = { type: ['number', 'null'] }
const en = (values: string[]) => ({ type: 'string', enum: values })

const target = { plato: nstr, alimento: nstr, cantidad: nnum, unidad: nstr }
const alternative = { type: 'object', properties: target }
const element = {
  type: 'object',
  properties: { ...target, alternativas: { type: 'array', items: alternative } },
}
const option = {
  type: 'object',
  properties: { nombre: str, texto: nstr, elementos: { type: 'array', items: element } },
  required: ['nombre', 'elementos'],
}
const days = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo']
const repeat = {
  type: 'object',
  properties: { semana: { type: 'integer', minimum: 1, maximum: 4 }, dia: en(days) },
  required: ['semana', 'dia'],
}
const slot = {
  type: 'object',
  properties: {
    comida: en(['desayuno', 'media_manana', 'almuerzo', 'merienda', 'cena']),
    semana: { type: ['integer', 'null'], minimum: 1, maximum: 4 },
    dia: { anyOf: [en(days), { type: 'null' }] },
    libre: { type: 'boolean' },
    opciones: { type: 'array', items: option },
    repite: repeat,
  },
  required: ['comida', 'opciones'],
}
const ingredient = {
  type: 'object',
  properties: {
    alimento: str,
    papel: en(['proteina_principal', 'hidrato_principal', 'periferico', 'basico']),
    cantidad: nnum,
    unidad: nstr,
    base: { anyOf: [en(['racion', 'tanda']), { type: 'null' }] },
    cuenta_kcal: { type: 'boolean' },
    porcentaje: nnum,
    racion_min_g: nnum,
    racion_max_g: nnum,
    corte: nstr,
  },
  required: ['alimento', 'papel'],
}
const newDish = {
  type: 'object',
  properties: {
    nombre: str,
    apto_tanda: { type: 'boolean' },
    dias_nevera: { type: 'integer', minimum: 1, maximum: 14 },
    ingredientes: { type: 'array', items: ingredient },
    pasos: { type: 'array', items: str },
  },
  required: ['nombre', 'ingredientes'],
}
const newFood = {
  type: 'object',
  properties: {
    nombre: str,
    tipo: en(['proteina', 'hidrato', 'otro']),
    kcal: { type: 'number' },
    proteina: { type: 'number' },
    hidratos: { type: 'number' },
    grasa: { type: 'number' },
    tienda: en(['fruteria', 'carniceria', 'mercadona', 'otra']),
    ubicacion: en(['despensa', 'nevera', 'congelador']),
    basico: { type: 'boolean' },
    conservacion: en(['se_congela', 'aguanta', 'semanal']),
    tipo_principal: en(['magra', 'grasa', 'conserva', 'huevo', 'claras', 'embutido', 'lacteo', 'queso_graso', 'con_hueso', 'seco', 'tuberculo', 'pan']),
    unidades: {
      type: 'array',
      items: { type: 'object', properties: { nombre: str, gramos: { type: 'number' } }, required: ['nombre', 'gramos'] },
    },
  },
  required: ['nombre', 'tipo', 'kcal', 'proteina', 'hidratos', 'grasa', 'tienda', 'ubicacion'],
}
const newUnit = {
  type: 'object',
  properties: { alimento: str, nombre: str, gramos: { type: 'number' } },
  required: ['alimento', 'nombre', 'gramos'],
}

const extras = {
  alimentos_nuevos: { type: 'array', items: newFood },
  unidades_nuevas: { type: 'array', items: newUnit },
}

export const JSON_SCHEMAS: Record<ChunkKind, object> = {
  outline: {
    type: 'object',
    properties: {
      nombre: nstr,
      semanas: { type: 'integer', minimum: 1, maximum: 4 },
      platos: { type: 'array', items: { type: 'string', maxLength: 80 } },
    },
    required: ['semanas', 'platos'],
  },
  fixed: {
    type: 'object',
    properties: { comidas: { type: 'array', items: slot }, ...extras },
    required: ['comidas'],
  },
  week: {
    type: 'object',
    properties: { comidas: { type: 'array', items: slot }, ...extras },
    required: ['comidas'],
  },
  dishes: {
    type: 'object',
    properties: { platos_nuevos: { type: 'array', items: newDish }, ...extras },
    required: ['platos_nuevos'],
  },
  foods: {
    type: 'object',
    properties: { alimentos_nuevos: extras.alimentos_nuevos },
    required: ['alimentos_nuevos'],
  },
}
