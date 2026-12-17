import * as z from 'zod'
import { PORTION_RANGE_MAX_G } from '@/lib/dishRange'
import { PREP_MAX_LENGTH } from '@/lib/dishPrep'
import { DISH_STEPS_MAX, DISH_STEP_MAX_LENGTH } from '@/lib/dishSteps'
import { MAX_ROTATION_WEEKS, isRotationWeek, type RotationWeek } from '@/lib/dietLabels'
import { normalizeSearch } from '@/lib/text'

z.config(z.locales.es())

export const DIET_FILE_VERSION = 1
const MAX_TEXT_LENGTH = 200_000
const NAME_MAX = 80
const OPTION_NAME_MAX = 120
const DESCRIPTION_MAX = 500
const UNIT_NAME_MAX = 30
const AMOUNT_MAX = 5000
const FRIDGE_DAYS_MIN = 1
const FRIDGE_DAYS_MAX = 14
const DEFAULT_FRIDGE_DAYS = 3
const KCAL_MAX = 900
const MACRO_MAX = 100
const MAX_SLOTS = 120
const MAX_OPTIONS = 20
const MAX_ITEMS = 20
export const MAX_ALTERNATIVES = 4
export const MAX_NEW_DISHES = 60
export const MAX_NEW_FOODS = 120
const MAX_INGREDIENTS = 30
const MAX_FOOD_UNITS = 10
const MAX_ERRORS_SHOWN = 50

const EMPTY_MESSAGE = 'Pega el JSON que te ha dado la IA.'
const TOO_LONG_MESSAGE = 'Es demasiado largo: pega solo el JSON de la dieta.'
const BROKEN_MESSAGE =
  'No es un JSON válido. Copia la respuesta entera de la IA, desde la primera llave hasta la última.'

// «Media mañana» → «media_manana»: la IA no siempre respeta acentos, mayúsculas ni guiones bajos.
const slug = (value: unknown) =>
  typeof value === 'string'
    ? value
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, '_')
    : value
const looseEnum = <const T extends readonly [string, ...string[]]>(values: T) => z.preprocess(slug, z.enum(values))

// «1,5» → 1.5; vacío, null o ausente → null.
const toNumber = (value: unknown) => {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') return value
  return value.trim() === '' ? null : Number(value.replace(',', '.'))
}
const looseNumber = z.preprocess(toNumber, z.number().positive().max(AMOUNT_MAX).nullable()).default(null)
// Igual, pero el número es obligatorio: un texto vacío cuenta como ausente, no como 0.
const requiredNumber = (schema: z.ZodNumber) =>
  z.preprocess((value) => {
    if (typeof value !== 'string') return value
    return value.trim() === '' ? undefined : Number(value.replace(',', '.'))
  }, schema)

const text = (max: number) => z.string().trim().min(1).max(max)
const optionalText = (max: number) => z.string().trim().max(max).nullish()
const weekNumber = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() !== '' ? Number(value) : value),
  z.number().int().min(1).max(MAX_ROTATION_WEEKS).pipe(z.custom<RotationWeek>(
    (value) => typeof value === 'number' && isRotationWeek(value),
  )),
)

const targetShape = {
  plato: text(NAME_MAX).nullish(),
  alimento: text(NAME_MAX).nullish(),
  cantidad: looseNumber,
  unidad: optionalText(UNIT_NAME_MAX),
}

type TargetFields = { plato?: string | null; alimento?: string | null; cantidad: number | null; unidad?: string | null }

// La misma regla para un elemento y para cada una de sus alternativas.
function checkTarget(item: TargetFields, ctx: z.RefinementCtx) {
  const hasDish = Boolean(item.plato)
  const hasFood = Boolean(item.alimento)
  if (hasDish === hasFood) {
    ctx.addIssue({
      code: 'custom',
      message: hasDish
        ? 'Cada elemento lleva un plato o un alimento, no los dos.'
        : 'Cada elemento lleva un plato o un alimento.',
    })
    return
  }
  if (hasDish && (item.cantidad !== null || item.unidad)) {
    ctx.addIssue({ code: 'custom', message: 'Los platos no llevan cantidad: la calcula la app.' })
  }
  if (item.unidad && item.cantidad === null) {
    ctx.addIssue({ code: 'custom', message: `Pon la cantidad de «${item.unidad}».`, path: ['cantidad'] })
  }
}

const alternative = z.object(targetShape).superRefine(checkTarget)
// Los «o» dentro de un elemento («pan integral o de centeno»); un null cuenta como ninguno.
const alternatives = z.preprocess((value) => value ?? [], z.array(alternative).max(MAX_ALTERNATIVES)).default([])

const element = z
  .object({ ...targetShape, alternativas: alternatives })
  .superRefine((item, ctx) => {
    checkTarget(item, ctx)
    const isDish = Boolean(item.plato)
    if (item.alternativas.some((other) => Boolean(other.plato) !== isDish)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Las alternativas de un elemento son del mismo tipo: todas platos o todas alimentos.',
      })
    }
  })

const option = z.object({
  nombre: text(OPTION_NAME_MAX),
  texto: optionalText(DESCRIPTION_MAX),
  elementos: z.array(element).min(1).max(MAX_ITEMS),
})

const DAYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'] as const

const slot = z.object({
  comida: looseEnum(['desayuno', 'media_manana', 'almuerzo', 'merienda', 'cena']),
  semana: weekNumber.nullable().default(null),
  dia: looseEnum(DAYS).nullable().default(null),
  libre: z.boolean().default(false),
  opciones: z.array(option).max(MAX_OPTIONS).default([]),
  // El día (de la misma comida) cuyas opciones repite este bloque; se copian al importar.
  repite: z.object({ semana: weekNumber, dia: looseEnum(DAYS) }).nullable().default(null),
})

const weekOutOfRange = (weeks: number, week: number) =>
  `La dieta tiene ${weeks} ${weeks === 1 ? 'semana' : 'semanas'}: esta comida es de la semana ${week}.`

type Slot = z.infer<typeof slot>

// Que el día original exista no se comprueba: tumbaría toda la importación al unir los trozos. Si no existe, el
// bloque se descarta al expandir y la revisión lo enseña como día que falta.
function checkRepeat(
  item: Slot,
  source: NonNullable<Slot['repite']>,
  weeks: number,
  issue: (field: 'repite' | 'opciones', message: string) => void,
) {
  if (item.semana === null || item.dia === null) {
    issue('repite', 'Un bloque que repite otro va en un día concreto: pon su semana y su día.')
  } else if (source.semana === item.semana && source.dia === item.dia) {
    issue('repite', 'Un bloque no puede repetirse a sí mismo.')
  }
  if (weeks >= 1 && source.semana > weeks) issue('repite', weekOutOfRange(weeks, source.semana))
  if (item.opciones.length > 0 || item.libre) {
    issue('opciones', 'Un bloque que repite otro no lleva opciones ni es libre: se copian del original.')
  }
}

// Porcentaje (1–100) de la proteína o del hidrato del plato que aporta una principal; «40,5» o «40» también valen.
const SHARE_MIN = 1
const SHARE_TOTAL = 100
const SHARE_TOLERANCE = 0.5
const percentNumber = z.preprocess(toNumber, z.number().min(SHARE_MIN).max(SHARE_TOTAL).nullable()).default(null)

// Rango por ración de una principal, en gramos del alimento tal como está en el catálogo.
const portionNumber = z.preprocess(toNumber, z.number().positive().max(PORTION_RANGE_MAX_G).nullable()).default(null)

const ingredient = z.object({
  alimento: text(NAME_MAX),
  papel: looseEnum(['proteina_principal', 'hidrato_principal', 'periferico', 'basico']),
  cantidad: looseNumber,
  unidad: optionalText(UNIT_NAME_MAX),
  base: looseEnum(['racion', 'tanda']).nullish(),
  cuenta_kcal: z.boolean().optional(),
  porcentaje: percentNumber,
  racion_min_g: portionNumber,
  racion_max_g: portionNumber,
  // Fase 34 A: corte o preparación del alimento en este plato («en filetes»); solo si la dieta lo dice.
  corte: optionalText(PREP_MAX_LENGTH),
})

const newDish = z.object({
  nombre: text(NAME_MAX),
  apto_tanda: z.boolean().default(false),
  dias_nevera: requiredNumber(z.number().int().min(FRIDGE_DAYS_MIN).max(FRIDGE_DAYS_MAX)).default(DEFAULT_FRIDGE_DAYS),
  ingredientes: z.array(ingredient).min(1).max(MAX_INGREDIENTS),
  pasos: z.array(z.string().trim().min(1).max(DISH_STEP_MAX_LENGTH)).max(DISH_STEPS_MAX).default([]),
})

const gramsSchema = requiredNumber(z.number().positive().max(AMOUNT_MAX))
const macro = requiredNumber(z.number().min(0).max(MACRO_MAX))

const newFood = z.object({
  nombre: text(NAME_MAX),
  tipo: looseEnum(['proteina', 'hidrato', 'otro']),
  kcal: requiredNumber(z.number().min(0).max(KCAL_MAX)),
  proteina: macro,
  hidratos: macro,
  grasa: macro,
  tienda: looseEnum(['fruteria', 'carniceria', 'mercadona', 'otra']),
  ubicacion: looseEnum(['despensa', 'nevera', 'congelador']),
  basico: z.boolean().default(false),
  conservacion: looseEnum(['se_congela', 'aguanta', 'semanal']).nullish(),
  // Un tipo inventado por Gemini no tumba la importación: el alimento queda sin tipo.
  tipo_principal: looseEnum(['magra', 'grasa', 'conserva', 'huevo', 'claras', 'embutido', 'lacteo', 'queso_graso', 'con_hueso', 'seco', 'tuberculo', 'pan']).nullish().catch(null),
  unidades: z.array(z.object({ nombre: text(UNIT_NAME_MAX), gramos: gramsSchema })).max(MAX_FOOD_UNITS).default([]),
})

const newUnit = z.object({ alimento: text(NAME_MAX), nombre: text(UNIT_NAME_MAX), gramos: gramsSchema })

// Fábrica y no `.extend()`: en zod 4 extender un objeto con superRefine lanza error.
// minSlots 0 es la versión «trozo» de la importación con Gemini (un trozo puede no traer comidas).
const buildDietFileSchema = (minSlots: number) => z
  .object({
    version: z.literal(DIET_FILE_VERSION),
    nombre: z.string().trim().max(NAME_MAX).nullable().default(null),
    semanas: weekNumber,
    comidas: z.array(slot).min(minSlots).max(MAX_SLOTS),
    platos_nuevos: z.array(newDish).max(MAX_NEW_DISHES).default([]),
    alimentos_nuevos: z.array(newFood).max(MAX_NEW_FOODS).default([]),
    unidades_nuevas: z.array(newUnit).max(MAX_NEW_FOODS).default([]),
  })
  .superRefine((file, ctx) => {
    const issue = (path: Array<string | number>, message: string) => ctx.addIssue({ code: 'custom', message, path })

    const seenSlots = new Set<string>()
    file.comidas.forEach((item, index) => {
      if ((item.semana === null) !== (item.dia === null)) {
        issue(['comidas', index, 'dia'], 'La semana y el día van juntos: pon los dos o ninguno.')
      }
      if (item.semana !== null && file.semanas >= 1 && item.semana > file.semanas) {
        issue(['comidas', index, 'semana'], weekOutOfRange(file.semanas, item.semana))
      }
      const key = `${item.comida}|${item.semana}|${item.dia}`
      if (seenSlots.has(key)) issue(['comidas', index], 'Esta comida está repetida.')
      seenSlots.add(key)
      if (item.repite) {
        checkRepeat(item, item.repite, file.semanas, (field, message) => issue(['comidas', index, field], message))
        return
      }
      if (item.libre && item.opciones.length > 0) {
        issue(['comidas', index, 'opciones'], 'Una comida libre no lleva opciones.')
      }
      if (!item.libre && item.opciones.length === 0) {
        issue(['comidas', index, 'opciones'], 'Pon al menos una opción o márcala como libre.')
      }
    })

    const seenDishes = new Set<string>()
    file.platos_nuevos.forEach((dish, index) => {
      const name = normalizeSearch(dish.nombre)
      if (seenDishes.has(name)) issue(['platos_nuevos', index, 'nombre'], 'Este plato está repetido.')
      seenDishes.add(name)
      // Varias principales del mismo tipo: sin ningún % se reparte a partes iguales; con alguno, todos y sumando 100.
      for (const [role, noun] of [['proteina_principal', 'de la proteína'], ['hidrato_principal', 'del hidrato']] as const) {
        const group = dish.ingredientes.filter((item) => item.papel === role)
        const given = group.filter((item) => item.porcentaje !== null)
        if (group.length < 2 || given.length === 0) continue
        const total = given.reduce((sum, item) => sum + (item.porcentaje ?? 0), 0)
        if (given.length < group.length || Math.abs(total - SHARE_TOTAL) > SHARE_TOLERANCE) {
          issue(['platos_nuevos', index, 'ingredientes'], `Los porcentajes ${noun} principal tienen que sumar ${SHARE_TOTAL}.`)
        }
      }
      dish.ingredientes.forEach((item, position) => {
        const isMain = item.papel === 'proteina_principal' || item.papel === 'hidrato_principal'
        if (!isMain && (item.racion_min_g !== null || item.racion_max_g !== null)) {
          issue(
            ['platos_nuevos', index, 'ingredientes', position],
            'El rango por ración (racion_min_g y racion_max_g) solo va en la proteína y el hidrato principales.',
          )
        }
        if (item.racion_min_g !== null && item.racion_max_g !== null && item.racion_max_g < item.racion_min_g) {
          issue(
            ['platos_nuevos', index, 'ingredientes', position, 'racion_max_g'],
            'El máximo por ración no puede ser menor que el mínimo.',
          )
        }
        if (item.papel === 'periferico' && (item.cantidad === null || !item.base)) {
          issue(
            ['platos_nuevos', index, 'ingredientes', position],
            'Un periférico lleva cantidad y base (ración o tanda).',
          )
        }
        if (item.unidad && item.cantidad === null) {
          issue(['platos_nuevos', index, 'ingredientes', position, 'cantidad'], `Pon la cantidad de «${item.unidad}».`)
        }
      })
    })
  })

export const dietFileSchema = buildDietFileSchema(1)
export const dietChunkSchema = buildDietFileSchema(0)

// Lo que se le pega a la IA para que corrija su respuesta: una petición y la lista de errores.
export function fixRequestText(errors: string[]): string {
  return ['Corrige estos errores del JSON y devuélvelo completo:', ...errors.map((message) => `- ${message}`)].join('\n')
}

export type DietFile = z.infer<typeof dietFileSchema>
export type ParseResult = { ok: true; file: DietFile } | { ok: false; errors: string[] }

const PATH_LABEL: Record<string, string> = {
  comidas: 'Comida',
  opciones: 'opción',
  elementos: 'elemento',
  alternativas: 'alternativa',
  platos_nuevos: 'Plato nuevo',
  ingredientes: 'ingrediente',
  alimentos_nuevos: 'Alimento nuevo',
  unidades_nuevas: 'Unidad nueva',
  unidades: 'unidad',
  pasos: 'paso',
}

// Cómo se nombra cada campo en una frase («Falta la lista de comidas»).
const FIELD_NAME: Record<string, string> = {
  version: 'la versión',
  nombre: 'el nombre',
  semanas: 'el número de semanas',
  semana: 'la semana',
  dia: 'el día',
  repite: 'el día que repite',
  comida: 'la comida',
  comidas: 'la lista de comidas',
  opciones: 'la lista de opciones',
  elementos: 'la lista de elementos',
  alternativas: 'la lista de alternativas',
  conservacion: 'la conservación',
  plato: 'el plato',
  alimento: 'el alimento',
  cantidad: 'la cantidad',
  unidad: 'la unidad',
  platos_nuevos: 'la lista de platos nuevos',
  alimentos_nuevos: 'la lista de alimentos nuevos',
  unidades_nuevas: 'la lista de unidades nuevas',
  ingredientes: 'la lista de ingredientes',
  papel: 'el papel',
  base: 'la base',
  dias_nevera: 'el dato de días en nevera',
  pasos: 'la lista de pasos',
  racion_min_g: 'el mínimo por ración',
  racion_max_g: 'el máximo por ración',
  tipo: 'el tipo',
  kcal: 'el dato de kcal',
  proteina: 'la proteína',
  hidratos: 'el dato de hidratos',
  grasa: 'la grasa',
  tienda: 'la tienda',
  ubicacion: 'la ubicación',
  unidades: 'la lista de unidades',
  gramos: 'el dato de gramos',
  texto: 'el texto',
}

const EXPECTED_TYPE: Record<string, string> = {
  string: 'un texto',
  number: 'un número',
  array: 'una lista',
  boolean: 'verdadero o falso (true o false)',
  object: 'un bloque { … }',
}

// Lo mínimo que usamos de un issue de zod; message es el texto ya traducido por zod.
type IssueLike = {
  path: ReadonlyArray<PropertyKey>
  message: string
  code?: string
  expected?: string
  origin?: string
  minimum?: number | bigint
  maximum?: number | bigint
  values?: ReadonlyArray<unknown>
}

function valueAt(json: unknown, path: ReadonlyArray<PropertyKey>): unknown {
  let current: unknown = json
  for (const key of path) {
    if (current === null || typeof current !== 'object') return undefined
    current = (current as Record<PropertyKey, unknown>)[key]
  }
  return current
}

const quoted = (values: ReadonlyArray<unknown>) => values.map((value) => `«${String(value)}»`).join(', ')

// Frases claras para los fallos más comunes; null = dejar el mensaje de zod. leaf: la frase ya nombra el campo.
function translate(issue: IssueLike, json: unknown): { message: string; leaf: boolean } | null {
  const key = String(issue.path.at(-1) ?? '')
  const field = FIELD_NAME[key] ?? `«${key}»`
  const missing = (value: unknown) => value === undefined || value === null || (typeof value === 'string' && value.trim() === '')

  if (issue.code === 'invalid_type' && missing(valueAt(json, issue.path))) {
    return { message: `Falta ${field}.`, leaf: true }
  }
  if (issue.code !== 'custom' && (key === 'semana' || key === 'semanas')) {
    return { message: `La semana tiene que ser un número de 1 a ${MAX_ROTATION_WEEKS}.`, leaf: true }
  }
  if (issue.code === 'invalid_type') {
    const expected = EXPECTED_TYPE[issue.expected ?? ''] ?? 'otro tipo de valor'
    return { message: `Revisa ${field}: se esperaba ${expected}.`, leaf: true }
  }
  if (issue.code === 'invalid_value' && issue.values) {
    return { message: `Valor no válido en ${field}. Usa uno de estos: ${quoted(issue.values)}.`, leaf: true }
  }
  if (issue.code === 'too_small' && issue.origin === 'array') {
    return { message: `Pon al menos ${issue.minimum} en ${field}.`, leaf: true }
  }
  if (issue.code === 'too_small' && issue.origin === 'string') {
    return { message: `No puede estar vacío: ${field}.`, leaf: true }
  }
  if (issue.code === 'too_big' && issue.origin === 'array') {
    return { message: `Hay demasiados en ${field}: como mucho ${issue.maximum}.`, leaf: true }
  }
  if (issue.code === 'too_big' && issue.origin === 'string') {
    return { message: `Es demasiado largo: ${field} admite hasta ${issue.maximum} caracteres.`, leaf: true }
  }
  if (issue.code === 'too_small' && issue.origin === 'number') {
    return { message: `Revisa ${field}: no puede bajar de ${issue.minimum}.`, leaf: true }
  }
  if (issue.code === 'too_big' && issue.origin === 'number') {
    return { message: `Revisa ${field}: no puede pasar de ${issue.maximum}.`, leaf: true }
  }
  return null
}

// ['comidas', 3, 'opciones', 0] → «Comida 4 › opción 1»; las claves de hoja van tal cual.
function formatPath(path: ReadonlyArray<PropertyKey>): string {
  const parts: string[] = []
  for (let i = 0; i < path.length; i += 1) {
    const key = String(path[i])
    const next = path[i + 1]
    const label = PATH_LABEL[key] ?? key
    if (typeof next === 'number') {
      parts.push(`${label} ${next + 1}`)
      i += 1
    } else if (typeof path[i] !== 'number') {
      parts.push(label)
    }
  }
  return parts.join(' › ')
}

// json: el JSON ya leído, para distinguir un campo que falta de uno con el tipo equivocado.
export function formatIssue(issue: IssueLike, json?: unknown): string {
  const translated = translate(issue, json)
  if (translated) {
    // Si el último tramo es un campo (no una posición), la frase ya lo nombra: se quita de la ruta.
    const where = formatPath(typeof issue.path.at(-1) === 'number' ? issue.path : issue.path.slice(0, -1))
    return where === '' ? translated.message : `${where}: ${translated.message}`
  }
  const where = formatPath(issue.path)
  return where === '' ? issue.message : `${where}: ${issue.message}`
}

// Quita las vallas ```json … ``` y se queda desde la primera llave hasta la última.
export function extractJson(raw: string): string {
  const unfenced = raw.replace(/```(?:json)?/gi, '')
  const start = unfenced.indexOf('{')
  const end = unfenced.lastIndexOf('}')
  return start === -1 || end < start ? unfenced.trim() : unfenced.slice(start, end + 1)
}

export function parseDietText(raw: string): ParseResult {
  if (raw.trim() === '') return { ok: false, errors: [EMPTY_MESSAGE] }
  if (raw.length > MAX_TEXT_LENGTH) return { ok: false, errors: [TOO_LONG_MESSAGE] }

  let json: unknown
  try {
    json = JSON.parse(extractJson(raw))
  } catch {
    return { ok: false, errors: [BROKEN_MESSAGE] }
  }
  return parseDietJson(json)
}

// Valida un JSON ya leído (el de un trozo de la importación o el de la dieta unida).
export function parseDietJson(json: unknown, schema: typeof dietFileSchema = dietFileSchema): ParseResult {
  const parsed = schema.safeParse(json)
  if (parsed.success) return { ok: true, file: parsed.data }
  return { ok: false, errors: parsed.error.issues.slice(0, MAX_ERRORS_SHOWN).map((issue) => formatIssue(issue, json)) }
}

export const BROKEN_JSON_MESSAGE = BROKEN_MESSAGE
