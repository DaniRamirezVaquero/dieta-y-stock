import * as z from 'zod'
import { isGramName, type Catalog } from '@/lib/dietImport'
import type { RotationWeek } from '@/lib/dietLabels'
import { buildDietPrompt, catalogLines } from '@/lib/dietPrompt'
import {
  BROKEN_JSON_MESSAGE,
  DIET_FILE_VERSION,
  dietChunkSchema,
  extractJson,
  fixRequestText,
  formatIssue,
  MAX_NEW_DISHES,
  MAX_NEW_FOODS,
  parseDietJson,
  type DietFile,
} from '@/lib/dietSchema'
import { foodKey } from '@/lib/foodNames'
import { normalizeSearch } from '@/lib/text'
import { sameUnit } from '@/lib/unitNames'
import { MAX_PROMPT_CHARS } from '../../supabase/functions/_shared/limits.ts'

export type ChunkKind = 'outline' | 'fixed' | 'week' | 'dishes' | 'foods'
// `complement`: trozo final «lo que falta» (recetas de platos fuera del índice + datos de alimentos no declarados). Es opcional.
export type ChunkSpec = {
  kind: ChunkKind
  week: RotationWeek | null
  position: number
  dishes: string[]
  foods: string[]
  complement?: true
}
// Alimento que la dieta usa y nadie declaró, con las unidades caseras con las que aparece.
export type MissingFood = { name: string; units: string[] }
export type Outline = { nombre: string | null; semanas: RotationWeek; platos: string[] }
export type ChunkPart = Pick<DietFile, 'comidas' | 'platos_nuevos' | 'alimentos_nuevos' | 'unidades_nuevas'>

export const DISHES_PER_CHUNK = 6
export const FOODS_PER_CHUNK = 40
export const MAX_OUTLINE_DISHES = 60
const NAME_MAX = 80
const DOCUMENT_HEADER = 'DIETA (texto extraído del documento):'

// Los modelos pequeños dan a veces nombres de plato de más de 80 caracteres: se acortan en una palabra entera.
const MIN_CUT = 40
function shorten(name: string): string {
  if (name.length <= NAME_MAX) return name
  const cut = name.slice(0, NAME_MAX)
  const space = cut.lastIndexOf(' ')
  return (space >= MIN_CUT ? cut.slice(0, space) : cut).trim()
}

const outlineSchema = z.object({
  nombre: z.string().trim().max(NAME_MAX).nullish().transform((value) => value || null),
  semanas: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() !== '' ? Number(value) : value),
    z.number().int().min(1).max(4),
  ),
  platos: z.array(z.string().trim().min(1).transform(shorten)).max(MAX_OUTLINE_DISHES),
})

const uniqueBy = <T>(items: T[], key: (item: T) => string): T[] => {
  const seen = new Set<string>()
  return items.filter((item) => {
    const id = key(item)
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}

export function readJson(answer: string): { ok: true; json: Record<string, unknown> } | { ok: false; errors: string[] } {
  try {
    const json: unknown = JSON.parse(extractJson(answer))
    if (json === null || typeof json !== 'object' || Array.isArray(json)) return { ok: false, errors: [BROKEN_JSON_MESSAGE] }
    return { ok: true, json: json as Record<string, unknown> }
  } catch {
    return { ok: false, errors: [BROKEN_JSON_MESSAGE] }
  }
}

// Los platos repetidos se quitan (no fallan): lo importante es la lista de nombres.
export function parseOutline(answer: string): { ok: true; outline: Outline } | { ok: false; errors: string[] } {
  const read = readJson(answer)
  if (!read.ok) return read
  const parsed = outlineSchema.safeParse(read.json)
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.issues.map((issue) => formatIssue(issue, read.json)) }
  }
  const { nombre, semanas, platos } = parsed.data
  return {
    ok: true,
    outline: { nombre, semanas: semanas as RotationWeek, platos: uniqueBy(platos, normalizeSearch) },
  }
}

// Tras el índice: fijas + una por semana + lotes de recetas de los platos que no están en el catálogo.
export function planChunks(outline: Outline, catalog: Catalog): ChunkSpec[] {
  const known = new Set(catalog.dishes.map((dish) => normalizeSearch(dish.name)))
  const missing = outline.platos.filter((name) => !known.has(normalizeSearch(name)))
  const specs: ChunkSpec[] = [{ kind: 'fixed', week: null, position: 0, dishes: [], foods: [] }]
  for (let week = 1; week <= outline.semanas; week += 1) {
    specs.push({ kind: 'week', week: week as RotationWeek, position: week, dishes: [], foods: [] })
  }
  for (let start = 0; start < missing.length; start += DISHES_PER_CHUNK) {
    specs.push({ kind: 'dishes', week: null, position: specs.length, dishes: missing.slice(start, start + DISHES_PER_CHUNK), foods: [] })
  }
  return specs
}

type Element = ChunkPart['comidas'][number]['opciones'][number]['elementos'][number]
// El elemento y los de sus «o»: todos pueden necesitar datos o receta.
const withAlternatives = (item: Element) => [item, ...item.alternativas]

// Alimentos que las partes usan sin declararlos (ni en `alimentos_nuevos` de ninguna parte ni en el catálogo).
// Sin repetir por nombre (gana la primera grafía) y sin pasar del tope de alimentos nuevos de un archivo.
export function undeclaredFoods(parts: ChunkPart[], catalog: Catalog): MissingFood[] {
  const declared = new Set(parts.flatMap((part) => part.alimentos_nuevos.map((food) => foodKey(food.nombre))))
  const known = new Set([...catalog.foods.map((food) => foodKey(food.name)), ...declared])
  const found = new Map<string, MissingFood>()
  const add = (name: string | null | undefined, unit: string | null | undefined) => {
    const trimmed = (name ?? '').trim()
    if (trimmed === '') return
    const key = foodKey(trimmed)
    if (known.has(key)) return
    const entry = found.get(key) ?? { name: trimmed, units: [] }
    const unitName = (unit ?? '').trim()
    if (!isGramName(unitName) && !entry.units.some((known) => normalizeSearch(known) === normalizeSearch(unitName))) {
      entry.units.push(unitName)
    }
    found.set(key, entry)
  }
  for (const part of parts) {
    for (const slot of part.comidas) {
      for (const option of slot.opciones) for (const item of option.elementos.flatMap(withAlternatives)) add(item.alimento, item.unidad)
    }
    for (const dish of part.platos_nuevos) for (const ingredient of dish.ingredientes) add(ingredient.alimento, ingredient.unidad)
  }
  return [...found.values()].slice(0, Math.max(0, MAX_NEW_FOODS - declared.size))
}

type UnitOwner = { name: string; units: string[] }

const isMainRole = (role: string) => role === 'proteina_principal' || role === 'hidrato_principal'

// Unidades caseras con las que se usa un alimento conocido (del catálogo o declarado) que no las tiene ni vienen en
// `unidades_nuevas`: la IA se las ha dejado y hay que pedirle sus gramos. Las principales de un plato no llevan unidad.
export function undeclaredUnits(parts: ChunkPart[], catalog: Catalog): MissingFood[] {
  const owners = new Map<string, UnitOwner>()
  const own = (name: string, units: string[]) => {
    const key = foodKey(name)
    if (!owners.has(key)) owners.set(key, { name, units: [...units] })
  }
  for (const food of catalog.foods) own(food.name, food.units.map((unit) => unit.name))
  for (const food of parts.flatMap((part) => part.alimentos_nuevos)) own(food.nombre, food.unidades.map((unit) => unit.nombre))
  for (const unit of parts.flatMap((part) => part.unidades_nuevas)) owners.get(foodKey(unit.alimento))?.units.push(unit.nombre)

  const found = new Map<string, MissingFood>()
  const add = (food: string | null | undefined, unit: string | null | undefined) => {
    const key = foodKey((food ?? '').trim())
    const owner = owners.get(key)
    const unitName = (unit ?? '').trim()
    if (!owner || isGramName(unitName) || owner.units.some((known) => sameUnit(known, unitName))) return
    const entry = found.get(key) ?? { name: owner.name, units: [] }
    if (!entry.units.some((known) => sameUnit(known, unitName))) entry.units.push(unitName)
    found.set(key, entry)
  }
  // La receta de un plato que ya existe se descarta al montar el borrador: sus unidades no hacen falta.
  const ownDishes = new Set(catalog.dishes.map((dish) => normalizeSearch(dish.name)))
  for (const part of parts) {
    for (const slot of part.comidas) {
      for (const option of slot.opciones) for (const item of option.elementos.flatMap(withAlternatives)) add(item.alimento, item.unidad)
    }
    for (const dish of part.platos_nuevos.filter((candidate) => !ownDishes.has(normalizeSearch(candidate.nombre)))) {
      for (const ingredient of dish.ingredientes) if (!isMainRole(ingredient.papel)) add(ingredient.alimento, ingredient.unidad)
    }
  }
  return [...found.values()]
}

// Platos que las comidas nombran y nadie declaró (ni el catálogo ni `platos_nuevos` de ninguna parte).
// Sin repetir (gana la primera grafía) y sin pasar del tope de platos nuevos de un archivo.
export function undeclaredDishes(parts: ChunkPart[], catalog: Catalog): string[] {
  const declared = new Set(parts.flatMap((part) => part.platos_nuevos.map((dish) => normalizeSearch(dish.nombre))))
  const known = new Set([...catalog.dishes.map((dish) => normalizeSearch(dish.name)), ...declared])
  const found = new Map<string, string>()
  for (const part of parts) {
    for (const slot of part.comidas) {
      for (const option of slot.opciones) {
        for (const item of option.elementos.flatMap(withAlternatives)) {
          const name = shorten((item.plato ?? '').trim())
          if (name === '') continue
          const key = normalizeSearch(name)
          if (!known.has(key) && !found.has(key)) found.set(key, name)
        }
      }
    }
  }
  return [...found.values()].slice(0, Math.max(0, MAX_NEW_DISHES - declared.size))
}

// Lotes de alimentos por pedir; `firstPosition` = lugar del primero en la dieta.
export function planFoodChunks(missing: MissingFood[], firstPosition: number): ChunkSpec[] {
  const specs: ChunkSpec[] = []
  for (let start = 0; start < missing.length; start += FOODS_PER_CHUNK) {
    const names = missing.slice(start, start + FOODS_PER_CHUNK).map((food) => food.name)
    specs.push({ kind: 'foods', week: null, position: firstPosition + specs.length, dishes: [], foods: names })
  }
  return specs
}

// Pide solo los datos de estos alimentos: sin el documento ni el catálogo, el prompt es siempre corto.
export function foodsPrompt(spec: ChunkSpec, missing: MissingFood[]): string {
  return [
    'Devuelve solo `alimentos_nuevos` con EXACTAMENTE estos alimentos, uno por nombre y con ese nombre exacto: macros por 100 g en crudo (tablas BEDCA), `tipo` (proteina, hidrato u otro), `tienda` (fruteria, carniceria, mercadona u otra), `ubicacion` (despensa, nevera o congelador), `basico` (aceite, sal, especias…), `conservacion` (semanal, aguanta o se_congela), `tipo_principal` solo si puede ser la proteína o el hidrato principal de un plato (magra, grasa, conserva, huevo, claras, embutido, lacteo, queso_graso, con_hueso, seco, tuberculo o pan) y, en `unidades`, los gramos de cada unidad casera indicada.',
    foodLines(spec, missing),
  ].join('\n\n')
}

const foodLines = (spec: ChunkSpec, missing: MissingFood[]) => {
  const wanted = new Set(spec.foods.map(foodKey))
  return missing
    .filter((food) => wanted.has(foodKey(food.name)))
    .map((food) => (food.units.length > 0 ? `- ${food.name} (unidades: ${food.units.join(', ')})` : `- ${food.name}`))
    .join('\n')
}

// Especificación de la petición final. Sin platos que faltar es el trozo `foods` de siempre; con platos, lotes de recetas
// (complemento) y el primero lleva además los primeros alimentos. En el caso normal (≤ 6 platos y ≤ 40 alimentos) es 1 trozo.
export function complementSpecs(foods: MissingFood[], dishes: string[], firstPosition: number): ChunkSpec[] {
  if (dishes.length === 0) return planFoodChunks(foods, firstPosition)
  const specs: ChunkSpec[] = []
  for (let start = 0; start < dishes.length; start += DISHES_PER_CHUNK) {
    const names = start === 0 ? foods.slice(0, FOODS_PER_CHUNK).map((food) => food.name) : []
    specs.push({
      kind: 'dishes',
      week: null,
      position: firstPosition + specs.length,
      dishes: dishes.slice(start, start + DISHES_PER_CHUNK),
      foods: names,
      complement: true,
    })
  }
  return [...specs, ...planFoodChunks(foods.slice(FOODS_PER_CHUNK), firstPosition + specs.length)]
}

// El complemento con platos lleva el documento (la receta es la del documento); los alimentos solos, no.
export function complementPrompt(spec: ChunkSpec, foods: MissingFood[], catalog: Catalog, text: string): string {
  if (!spec.complement) return foodsPrompt(spec, foods)
  const lines = foodLines(spec, foods)
  const parts = [
    `PARTE: lo que falta. Devuelve \`platos_nuevos\` con la receta de EXACTAMENTE estos platos, uno por nombre y con ese nombre exacto (la del documento; si no viene, la receta habitual en casa):\n${nameList(spec.dishes)}`,
  ]
  if (lines !== '') {
    parts.push(
      `Y en \`alimentos_nuevos\`, EXACTAMENTE estos alimentos con macros por 100 g en crudo (tablas BEDCA) y, en \`unidades\`, los gramos de cada unidad casera indicada:\n${lines}`,
    )
  }
  parts.push('Declara también en `alimentos_nuevos` cualquier otro alimento que usen estas recetas y no esté en la lista.')
  return [buildDietPrompt(catalog), parts.join('\n\n'), `${DOCUMENT_HEADER}\n\n${text}`].join('\n\n')
}

// Trozos y prompts de la petición final. Si con el documento no caben, se piden solo los alimentos (los platos se quedan
// vacíos en la revisión); si ni así caben, null: se une sin complemento.
export function planComplement(
  foods: MissingFood[],
  dishes: string[],
  firstPosition: number,
  catalog: Catalog,
  text: string,
): { specs: ChunkSpec[]; prompts: string[] } | null {
  for (const names of [dishes, []]) {
    const specs = complementSpecs(foods, names, firstPosition)
    const prompts = specs.map((spec) => complementPrompt(spec, foods, catalog, text))
    if (specs.length > 0 && prompts.every(promptFits)) return { specs, prompts }
    if (names.length === 0) break
  }
  return null
}

export function outlinePrompt(text: string, catalog: Catalog): string {
  return [
    'Te paso el texto de la dieta de mi nutricionista. Devuelve un JSON con: `nombre` (el título de la dieta o null), `semanas` (número de semanas del ciclo de almuerzos y cenas, de 1 a 4, contando las que repiten otra: «la semana 3 es igual que la 1» son 3; si la semana 2 solo trae de lunes a viernes, siguen siendo 2) y `platos`: los nombres de todos los platos cocinados de la dieta, uno por plato y sin repetir, con un nombre corto de 80 caracteres como máximo (resume si hace falta); cada alternativa «o …» es un plato distinto. Si un plato coincide con uno de la lista de platos que ya tengo, usa exactamente ese nombre.',
    catalogLines(catalog).dishes,
    `${DOCUMENT_HEADER}\n\n${text}`,
  ].join('\n\n')
}

const nameList = (names: string[]) => names.map((name) => `- ${name}`).join('\n')

function instruction(spec: ChunkSpec, outline: Outline): string {
  const names = nameList(outline.platos)
  if (spec.kind === 'fixed') {
    return `PARTE: comidas fijas. Devuelve solo las comidas que tienen las mismas opciones todos los días (normalmente desayuno, media mañana y merienda), con \`semana\` y \`dia\` a null, una opción por cada alternativa de la comida (un «o» dentro de un elemento va en sus \`alternativas\`; una elección libre dentro de un grupo, como una lista de frutas, es un solo elemento genérico). Si una opción lleva un plato, usa exactamente uno de estos nombres:\n${names}`
  }
  if (spec.kind === 'week') {
    return `PARTE: semana ${spec.week} de ${outline.semanas}. Devuelve solo las comidas que cambian según el día (almuerzos y cenas) de la semana ${spec.week}: un bloque por comida y día que aparezca en el texto, con \`semana\`: ${spec.week}. Si el texto dice que un día o la semana entera repite otro, pon esos bloques con \`opciones: []\` y \`repite\` (semana y día del original, misma comida). No añadas días de los que el texto no diga nada. Para el plato de cada opción usa exactamente uno de estos nombres:\n${names}`
  }
  return `PARTE: recetas. Devuelve solo \`platos_nuevos\` con la receta de EXACTAMENTE estos platos, uno por nombre y con ese nombre exacto:\n${nameList(spec.dishes)}\nUsa \`alimentos_nuevos\` y \`unidades_nuevas\` solo para alimentos que no estén en la lista.`
}

export function chunkPrompt(spec: ChunkSpec, outline: Outline, text: string, catalog: Catalog): string {
  return [buildDietPrompt(catalog), instruction(spec, outline), `${DOCUMENT_HEADER}\n\n${text}`].join('\n\n')
}

// La función de Gemini rechaza prompts de más de MAX_PROMPT_CHARS: el cliente lo comprueba antes de enviar.
export const promptFits = (prompt: string) => prompt.length <= MAX_PROMPT_CHARS

const MIN_ANSWER_KEPT = 500
const CUT_MARK = '\n…(respuesta recortada)'

// Pide la corrección. Si no cabe con la respuesta entera, se recorta la respuesta anterior; si ni así cabe, null
// (no se pide la corrección y el trozo falla como no válido).
export function fixPrompt(prompt: string, answer: string, errors: string[]): string | null {
  const build = (previous: string) => `${prompt}\n\nTu respuesta anterior:\n${previous}\n\n${fixRequestText(errors)}`
  const full = build(answer)
  if (promptFits(full)) return full
  const room = MAX_PROMPT_CHARS - (full.length - answer.length) - CUT_MARK.length
  if (room < MIN_ANSWER_KEPT) return null
  return build(answer.slice(0, room) + CUT_MARK)
}

// Quita del JSON crudo los bloques que no son de este trozo, antes de validar: no deben dar errores.
function scopeSlots(spec: ChunkSpec, json: Record<string, unknown>): Record<string, unknown> {
  if (spec.kind === 'foods') return { ...json, comidas: [], platos_nuevos: [], unidades_nuevas: [] }
  if (spec.kind === 'dishes') return { ...json, comidas: [] }
  const slots = Array.isArray(json.comidas) ? json.comidas : []
  const inScope = (slot: unknown) => {
    const week = (slot as { semana?: unknown } | null)?.semana
    const number = week === null || week === undefined || week === '' ? null : Number(week)
    return spec.kind === 'fixed' ? number === null : number === spec.week
  }
  return { ...json, comidas: slots.filter(inScope), platos_nuevos: [] }
}

export function parseChunkAnswer(
  spec: ChunkSpec,
  outline: Outline,
  answer: string,
): { ok: true; part: ChunkPart } | { ok: false; errors: string[] } {
  const read = readJson(answer)
  if (!read.ok) return read
  const wrapped = {
    version: DIET_FILE_VERSION,
    nombre: null,
    semanas: outline.semanas,
    comidas: [],
    platos_nuevos: [],
    alimentos_nuevos: [],
    unidades_nuevas: [],
    ...scopeSlots(spec, read.json),
  }
  const parsed = parseDietJson(wrapped, dietChunkSchema)
  if (!parsed.ok) return parsed
  const { comidas, platos_nuevos, alimentos_nuevos, unidades_nuevas } = parsed.file

  if (spec.kind === 'week' && comidas.length === 0) {
    return { ok: false, errors: [`Falta la semana ${spec.week}: no ha devuelto ninguna comida.`] }
  }
  if (spec.kind === 'foods') {
    // Se queda con lo pedido; lo que falte no es error: esos alimentos se crean sin datos en la revisión.
    const wantedFoods = new Set(spec.foods.map(foodKey))
    const kept = alimentos_nuevos.filter((food) => wantedFoods.has(foodKey(food.nombre)))
    return { ok: true, part: { comidas: [], platos_nuevos: [], alimentos_nuevos: kept, unidades_nuevas: [] } }
  }
  if (spec.kind !== 'dishes') return { ok: true, part: { comidas, platos_nuevos: [], alimentos_nuevos, unidades_nuevas } }

  if (spec.complement) {
    // Complemento: lo que falte no es error (esos platos se quedan vacíos en la revisión). Las recetas pueden traer
    // alimentos nuevos, así que se conservan todos los `alimentos_nuevos` y `unidades_nuevas`.
    const wantedDishes = new Set(spec.dishes.map(normalizeSearch))
    const kept = platos_nuevos.filter((dish) => wantedDishes.has(normalizeSearch(dish.nombre)))
    return { ok: true, part: { comidas: [], platos_nuevos: kept, alimentos_nuevos, unidades_nuevas } }
  }

  const wanted = new Set(spec.dishes.map(normalizeSearch))
  const kept = platos_nuevos.filter((dish) => wanted.has(normalizeSearch(dish.nombre)))
  const have = new Set(kept.map((dish) => normalizeSearch(dish.nombre)))
  const errors = spec.dishes.filter((name) => !have.has(normalizeSearch(name))).map((name) => `Falta la receta de «${name}».`)
  return errors.length > 0 ? { ok: false, errors } : { ok: true, part: { comidas: [], platos_nuevos: kept, alimentos_nuevos, unidades_nuevas } }
}

// Gramos que llegan dentro de un alimento que ya existe (del catálogo o declarado antes): ese alimento se descarta al
// unir, así que sus unidades pasan a `unidades_nuevas`.
function unitsOfKnownFoods(parts: ChunkPart[], catalog: Catalog): ChunkPart['unidades_nuevas'] {
  const known = new Map(catalog.foods.map((food) => [foodKey(food.name), new Set(food.units.map((unit) => normalizeSearch(unit.name)))]))
  return parts
    .flatMap((part) => part.alimentos_nuevos)
    .flatMap((food) => {
      const key = foodKey(food.nombre)
      const units = known.get(key)
      if (!units) {
        known.set(key, new Set())
        return []
      }
      return food.unidades
        .filter((unit) => !units.has(normalizeSearch(unit.nombre)))
        .map((unit) => ({ alimento: food.nombre, nombre: unit.nombre, gramos: unit.gramos }))
    })
}

export function mergeChunks(outline: Outline, parts: ChunkPart[], catalog: Catalog): DietFile {
  const knownFoods = new Set(catalog.foods.map((food) => foodKey(food.name)))
  return {
    version: DIET_FILE_VERSION,
    nombre: outline.nombre,
    semanas: outline.semanas,
    comidas: parts.flatMap((part) => part.comidas),
    platos_nuevos: uniqueBy(parts.flatMap((part) => part.platos_nuevos), (dish) => normalizeSearch(dish.nombre)),
    // Flash Lite repite a veces alimentos del catálogo: se quitan para que no cuenten en los límites ni en la revisión.
    alimentos_nuevos: uniqueBy(
      parts.flatMap((part) => part.alimentos_nuevos).filter((food) => !knownFoods.has(foodKey(food.nombre))),
      (food) => foodKey(food.nombre),
    ),
    // Las declaradas aparte van primero: ganan a las que llegan dentro de un alimento.
    unidades_nuevas: uniqueBy(
      [...parts.flatMap((part) => part.unidades_nuevas), ...unitsOfKnownFoods(parts, catalog)],
      (unit) => `${foodKey(unit.alimento)}|${normalizeSearch(unit.nombre)}`,
    ).slice(0, MAX_NEW_FOODS),
  }
}
