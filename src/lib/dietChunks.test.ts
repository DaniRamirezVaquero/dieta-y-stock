import { describe, expect, it } from 'vitest'
import { answerForFake } from '../../supabase/functions/_shared/fakeAnswers.ts'
import { MAX_PROMPT_CHARS } from '../../supabase/functions/_shared/limits.ts'
import {
  chunkPrompt,
  complementPrompt,
  complementSpecs,
  planComplement,
  readJson,
  undeclaredDishes,
  DISHES_PER_CHUNK,
  FOODS_PER_CHUNK,
  fixPrompt,
  foodsPrompt,
  planFoodChunks,
  undeclaredFoods,
  undeclaredUnits,
  type ChunkPart,
  promptFits,
  mergeChunks,
  outlinePrompt,
  parseChunkAnswer,
  parseOutline,
  planChunks,
  type ChunkSpec,
  type Outline,
} from './dietChunks'
import { MAX_NEW_FOODS, dietChunkSchema, dietFileSchema } from './dietSchema'
import { CATALOG, food } from './dietTestKit'

const TEXT = 'Desayuno: tostada con tomate. Lunes: lentejas.'
const outline = (platos: string[], semanas: 1 | 2 = 2): Outline => ({ nombre: 'Dieta', semanas, platos })

const slot = (semana: number | null, dia: string | null, comida = 'almuerzo') => ({
  comida,
  semana,
  dia,
  libre: true,
  opciones: [],
})
const dishJson = (nombre: string) => ({
  nombre,
  ingredientes: [{ alimento: 'Lentejas', papel: 'hidrato_principal', racion_min_g: 60, racion_max_g: 90 }],
})

describe('parseOutline', () => {
  it('lee el índice y quita los platos repetidos', () => {
    const result = parseOutline('```json\n{"nombre":" Dieta ","semanas":2,"platos":["Lentejas","lentejas","Paella"]}\n```')
    expect(result).toEqual({ ok: true, outline: { nombre: 'Dieta', semanas: 2, platos: ['Lentejas', 'Paella'] } })
  })
  it('acorta los nombres de plato de más de 80 caracteres en una palabra entera', () => {
    const long = `${'Lentejas '.repeat(11)}final`
    const result = parseOutline(JSON.stringify({ semanas: 1, platos: [long, 'x'.repeat(100)] }))
    if (!result.ok) throw new Error('debería valer')
    expect(result.outline.platos[0].length).toBeLessThanOrEqual(80)
    expect(result.outline.platos[0].endsWith('Lentejas')).toBe(true)
    expect(result.outline.platos[1]).toHaveLength(80)
  })
  it('un nombre vacío es null', () => {
    const result = parseOutline('{"nombre":"","semanas":1,"platos":[]}')
    expect(result.ok && result.outline.nombre).toBeNull()
  })
  it('rechaza JSON roto y semanas fuera de rango', () => {
    expect(parseOutline('no es json').ok).toBe(false)
    expect(parseOutline('[1]').ok).toBe(false)
    expect(parseOutline('{"semanas":9,"platos":[]}').ok).toBe(false)
  })
})

describe('planChunks', () => {
  it('2 semanas y 13 platos nuevos → 1 fija + 2 semanas + 3 lotes', () => {
    const names = Array.from({ length: 13 }, (_, index) => `Plato ${index}`)
    const specs = planChunks(outline(names), CATALOG)
    expect(specs.map((spec) => spec.kind)).toEqual(['fixed', 'week', 'week', 'dishes', 'dishes', 'dishes'])
    expect(specs.filter((spec) => spec.kind === 'dishes').map((spec) => spec.dishes.length)).toEqual([6, 6, 1])
    expect(specs.map((spec) => spec.position)).toEqual([0, 1, 2, 3, 4, 5])
  })
  it('no pide recetas de platos que ya están en el catálogo', () => {
    const specs = planChunks(outline(['lentejas con verduras', 'Paella']), CATALOG)
    expect(specs.find((spec) => spec.kind === 'dishes')?.dishes).toEqual(['Paella'])
  })
  it('sin platos nuevos no hay lotes de recetas', () => {
    const specs = planChunks(outline(['Lentejas con verduras'], 1), CATALOG)
    expect(specs.map((spec) => spec.kind)).toEqual(['fixed', 'week'])
  })
})

describe('prompts', () => {
  const week: ChunkSpec = { kind: 'week', week: 2, position: 2, dishes: [], foods: [] }
  it('el del índice lleva las instrucciones, los platos del catálogo y el texto', () => {
    const prompt = outlinePrompt(TEXT, CATALOG)
    expect(prompt).toContain('`semanas`')
    expect(prompt).toContain('80 caracteres como máximo')
    expect(prompt).toContain('- Lentejas con verduras')
    expect(prompt).toContain(TEXT)
  })
  it('los días y semanas que repiten otros cuentan y se marcan con «repite»', () => {
    expect(outlinePrompt(TEXT, CATALOG)).toContain('contando las que repiten otra')
    const prompt = chunkPrompt(week, outline(['Paella']), TEXT, CATALOG)
    expect(prompt).toContain('pon esos bloques con `opciones: []` y `repite`')
    expect(prompt).not.toContain('No añadas días que no estén en el texto')
  })
  it('una semana que solo repite otra es válida', () => {
    const answer = JSON.stringify({
      comidas: [{ comida: 'cena', semana: 2, dia: 'lunes', opciones: [], repite: { semana: 1, dia: 'lunes' } }],
    })
    expect(parseChunkAnswer(week, outline([]), answer).ok).toBe(true)
  })
  it('el de la semana lleva la parte, los nombres exactos, el catálogo y el texto', () => {
    const prompt = chunkPrompt(week, outline(['Paella']), TEXT, CATALOG)
    expect(prompt).toContain('PARTE: semana 2 de 2')
    expect(prompt).toContain('- Paella')
    expect(prompt).toContain('Alimentos que ya tengo')
    expect(prompt).toContain(TEXT)
  })
  it('el de las fijas y el de recetas', () => {
    expect(chunkPrompt({ kind: 'fixed', week: null, position: 0, dishes: [], foods: [] }, outline([]), TEXT, CATALOG)).toContain('PARTE: comidas fijas')
    const dishes = chunkPrompt({ kind: 'dishes', week: null, position: 3, dishes: ['Paella'], foods: [] }, outline(['Paella']), TEXT, CATALOG)
    expect(dishes).toContain('PARTE: recetas')
    expect(dishes).toContain('EXACTAMENTE estos platos')
  })
  it('la corrección añade la respuesta anterior y los errores', () => {
    const prompt = fixPrompt('P', '{"a":1}', ['Falta algo.'])
    expect(prompt).toContain('Tu respuesta anterior:\n{"a":1}')
    expect(prompt).toContain('- Falta algo.')
  })
  it('con una respuesta enorme la recorta para que quepa', () => {
    const prompt = fixPrompt('P'.repeat(10_000), 'r'.repeat(MAX_PROMPT_CHARS), ['Falta algo.'])
    expect(prompt).not.toBeNull()
    expect(promptFits(prompt ?? '')).toBe(true)
    expect(prompt).toContain('(respuesta recortada)')
    expect(prompt).toContain('- Falta algo.')
  })
  it('si ni recortando cabe, no se pide la corrección', () => {
    expect(fixPrompt('P'.repeat(MAX_PROMPT_CHARS - 100), 'r'.repeat(5_000), ['Falta algo.'])).toBeNull()
  })
  it('promptFits respeta el límite de la función', () => {
    expect(promptFits('a'.repeat(MAX_PROMPT_CHARS))).toBe(true)
    expect(promptFits('a'.repeat(MAX_PROMPT_CHARS + 1))).toBe(false)
  })
})

describe('parseChunkAnswer', () => {
  const fixed: ChunkSpec = { kind: 'fixed', week: null, position: 0, dishes: [], foods: [] }
  const week2: ChunkSpec = { kind: 'week', week: 2, position: 2, dishes: [], foods: [] }
  const dishes: ChunkSpec = { kind: 'dishes', week: null, position: 3, dishes: ['Paella', 'Gazpacho'], foods: [] }
  const out = outline(['Paella', 'Gazpacho'])

  it('fijas: se queda con los bloques sin semana', () => {
    const answer = JSON.stringify({ comidas: [slot(null, null, 'desayuno'), slot(1, 'lunes')] })
    const result = parseChunkAnswer(fixed, out, answer)
    expect(result.ok && result.part.comidas).toHaveLength(1)
  })
  it('semana: filtra los bloques de otras semanas', () => {
    const answer = JSON.stringify({ comidas: [slot(1, 'lunes'), slot(2, 'lunes'), slot(2, 'martes')] })
    const result = parseChunkAnswer(week2, out, answer)
    expect(result.ok && result.part.comidas.map((item) => item.dia)).toEqual(['lunes', 'martes'])
  })
  it('semana vacía → error', () => {
    const result = parseChunkAnswer(week2, out, JSON.stringify({ comidas: [slot(1, 'lunes')] }))
    expect(result).toEqual({ ok: false, errors: ['Falta la semana 2: no ha devuelto ninguna comida.'] })
  })
  it('recetas: solo los platos pedidos, y todos', () => {
    const ok = parseChunkAnswer(dishes, out, JSON.stringify({ platos_nuevos: [dishJson('paella'), dishJson('Gazpacho'), dishJson('Otro')] }))
    expect(ok.ok && ok.part.platos_nuevos.map((dish) => dish.nombre)).toEqual(['paella', 'Gazpacho'])
    const missing = parseChunkAnswer(dishes, out, JSON.stringify({ platos_nuevos: [dishJson('Paella')] }))
    expect(missing).toEqual({ ok: false, errors: ['Falta la receta de «Gazpacho».'] })
  })
  it('recetas: ignora las comidas; fijas y semanas, los platos nuevos', () => {
    const answer = JSON.stringify({ comidas: [slot(1, 'lunes')], platos_nuevos: [dishJson('Paella'), dishJson('Gazpacho')] })
    const result = parseChunkAnswer(dishes, out, answer)
    expect(result.ok && result.part.comidas).toEqual([])
    const fixedWithDishes = parseChunkAnswer(fixed, out, JSON.stringify({ comidas: [], platos_nuevos: [dishJson('X')] }))
    expect(fixedWithDishes.ok && fixedWithDishes.part.platos_nuevos).toEqual([])
  })
  it('JSON roto y esquema inválido dan errores', () => {
    expect(parseChunkAnswer(fixed, out, 'nada').ok).toBe(false)
    expect(parseChunkAnswer(fixed, out, '[]').ok).toBe(false)
    const invalid = parseChunkAnswer(fixed, out, JSON.stringify({ comidas: [{ comida: 'brunch', opciones: [] }] }))
    expect(invalid.ok).toBe(false)
  })
})

describe('mergeChunks', () => {
  const unit = { alimento: 'Pan integral', nombre: 'tostada', gramos: 30 }
  const newFood = (nombre: string) => ({
    nombre, tipo: 'otro' as const, kcal: 1, proteina: 1, hidratos: 1, grasa: 1,
    tienda: 'otra' as const, ubicacion: 'despensa' as const, basico: false, unidades: [],
  })

  it('quita duplicados y los alimentos que ya están en el catálogo', () => {
    const empty = { comidas: [], platos_nuevos: [], alimentos_nuevos: [], unidades_nuevas: [] }
    const merged = mergeChunks(
      outline(['Paella']),
      [
        { ...empty, alimentos_nuevos: [newFood('Curry'), newFood('Tomate')], unidades_nuevas: [unit] },
        { ...empty, alimentos_nuevos: [newFood('curry')], unidades_nuevas: [{ ...unit, alimento: 'pan integral' }] },
      ],
      { ...CATALOG, foods: [...CATALOG.foods, food('f-x', 'Pan raro')] },
    )
    expect(merged.alimentos_nuevos.map((item) => item.nombre)).toEqual(['Curry'])
    expect(merged.unidades_nuevas).toHaveLength(1)
    expect(merged.nombre).toBe('Dieta')
  })
})

describe('respuestas del modo falso', () => {
  it('unidas pasan el esquema de la dieta (el E2E llega a la revisión)', () => {
    const out = outline(['Lentejas estofadas de prueba'], 1)
    const parts = planChunks(out, CATALOG).map((spec) => {
      const result = parseChunkAnswer(spec, out, answerForFake(spec.kind))
      if (!result.ok) throw new Error(result.errors.join(' '))
      return result.part
    })
    expect(dietFileSchema.safeParse(mergeChunks(out, parts, CATALOG)).success).toBe(true)
  })
})

describe('trozo foods', () => {
  const partOf = (json: Record<string, unknown>): ChunkPart => {
    const file = dietChunkSchema.parse({ version: 1, semanas: 1, comidas: [], ...json })
    return {
      comidas: file.comidas,
      platos_nuevos: file.platos_nuevos,
      alimentos_nuevos: file.alimentos_nuevos,
      unidades_nuevas: file.unidades_nuevas,
    }
  }
  const DAYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo']
  const slotWith = (elementos: unknown[], dia = 'lunes') => ({
    comida: 'almuerzo',
    semana: 1,
    dia,
    opciones: [{ nombre: 'A', elementos }],
  })
  const declared = (nombre: string) => ({
    nombre,
    tipo: 'otro',
    kcal: 10,
    proteina: 1,
    hidratos: 1,
    grasa: 1,
    tienda: 'otra',
    ubicacion: 'despensa',
    basico: false,
    unidades: [],
  })

  it('undeclaredFoods lista lo que se usa sin declarar ni estar en el catálogo, con sus unidades', () => {
    const part = partOf({
      comidas: [slotWith([
        { alimento: 'Kéfir', cantidad: 2, unidad: 'vaso' },
        { alimento: 'kefires', cantidad: 1, unidad: 'ud' },
        { alimento: 'Tomate', cantidad: 1, unidad: null },
        { alimento: 'Quinoa', cantidad: 50, unidad: 'g' },
      ])],
      platos_nuevos: [{ nombre: 'Guiso', ingredientes: [{ alimento: 'Boniato', papel: 'hidrato_principal' }] }],
    })
    expect(undeclaredFoods([part], CATALOG)).toEqual([
      { name: 'Kéfir', units: ['vaso', 'ud'] },
      { name: 'Quinoa', units: [] },
      { name: 'Boniato', units: [] },
    ])
  })

  it('undeclaredFoods no pide lo declarado en otro trozo ni lo del catálogo en plural', () => {
    const uses = partOf({ comidas: [slotWith([{ alimento: 'Kéfir', cantidad: 1 }, { alimento: 'Tomates', cantidad: 1 }])] })
    const other = partOf({ alimentos_nuevos: [declared('Kefir')] })
    expect(undeclaredFoods([uses, other], CATALOG)).toEqual([])
  })

  it('undeclaredFoods respeta el tope de alimentos nuevos', () => {
    const names = Array.from({ length: 130 }, (_, index) => `Alimento raro ${String.fromCharCode(97 + (index % 26))}${index}`)
    const part = partOf({
      comidas: Array.from({ length: Math.ceil(names.length / 20) }, (_, block) =>
        slotWith(names.slice(block * 20, block * 20 + 20).map((alimento) => ({ alimento, cantidad: 1 })), DAYS[block]),
      ),
      alimentos_nuevos: [declared('Declarado uno'), declared('Declarado dos')],
    })
    expect(undeclaredFoods([part], CATALOG)).toHaveLength(MAX_NEW_FOODS - 2)
  })

  it('undeclaredUnits lista las unidades que un alimento conocido no tiene ni nadie declara', () => {
    const uses = partOf({
      comidas: [slotWith([
        { alimento: 'Tomate', cantidad: 1, unidad: 'puñado' },
        { alimento: 'tomates', cantidad: 1, unidad: 'ud' },
        { alimento: 'Tomate', cantidad: 20, unidad: 'g' },
        { alimento: 'Pan integral', cantidad: 1, unidad: 'tostada' },
        { alimento: 'Nuez de Brasil', cantidad: 1, unidad: 'puñado' },
        { alimento: 'Quinoa', cantidad: 1, unidad: 'vaso' },
      ])],
      platos_nuevos: [{
        nombre: 'Guiso',
        ingredientes: [
          { alimento: 'Arroz basmati', papel: 'periferico', cantidad: 1, unidad: 'taza', base: 'racion' },
          { alimento: 'Pechuga de pollo', papel: 'proteina_principal', cantidad: 1, unidad: 'filete' },
        ],
      }],
    })
    const other = partOf({
      alimentos_nuevos: [declared('Nuez de Brasil')],
      unidades_nuevas: [{ alimento: 'Pan integral', nombre: 'Tostada', gramos: 30 }],
    })
    expect(undeclaredUnits([uses, other], CATALOG)).toEqual([
      { name: 'Tomate', units: ['puñado'] },
      { name: 'Nuez de Brasil', units: ['puñado'] },
      { name: 'Arroz basmati', units: ['taza'] },
    ])
  })

  it('undeclaredUnits no pide plurales ni sinónimos de una unidad, ni las de recetas que ya tengo', () => {
    const part = partOf({
      comidas: [slotWith([
        { alimento: 'Tomate', cantidad: 2, unidad: 'unidades' },
        { alimento: 'Tomate', cantidad: 1, unidad: 'pieza' },
        { alimento: 'Pan integral', cantidad: 2, unidad: 'mini bocadillos' },
        { alimento: 'Arroz basmati', cantidad: 1, unidad: 'puñado' },
        { alimento: 'Arroz basmati', cantidad: 2, unidad: 'puñados' },
      ])],
      platos_nuevos: [{
        nombre: 'Lentejas con verduras',
        ingredientes: [{ alimento: 'Tomate', papel: 'periferico', cantidad: 1, unidad: 'taza', base: 'racion' }],
      }],
    })
    expect(undeclaredUnits([part], CATALOG)).toEqual([{ name: 'Arroz basmati', units: ['puñado'] }])
  })

  it('mergeChunks pasa a unidades_nuevas los gramos que llegan en alimentos ya conocidos', () => {
    const withUnits = (nombre: string, unidades: Array<[string, number]>) => ({
      ...declared(nombre),
      unidades: unidades.map(([unit, gramos]) => ({ nombre: unit, gramos })),
    })
    const first = partOf({
      alimentos_nuevos: [declared('Nuez de Brasil')],
      unidades_nuevas: [{ alimento: 'Pan integral', nombre: 'tostada', gramos: 30 }],
    })
    const second = partOf({
      alimentos_nuevos: [
        withUnits('Tomate', [['puñado', 40], ['ud', 120]]),
        withUnits('Pan integral', [['Tostada', 99]]),
        withUnits('Nuez de Brasil', [['puñado', 25]]),
      ],
    })
    expect(mergeChunks(outline([], 1), [first, second], CATALOG).unidades_nuevas).toEqual([
      { alimento: 'Pan integral', nombre: 'tostada', gramos: 30 },
      { alimento: 'Tomate', nombre: 'puñado', gramos: 40 },
      { alimento: 'Nuez de Brasil', nombre: 'puñado', gramos: 25 },
    ])
  })

  it('planFoodChunks reparte en lotes', () => {
    const missing = Array.from({ length: 85 }, (_, index) => ({ name: `A${index}`, units: [] }))
    const specs = planFoodChunks(missing, 5)
    expect(specs.map((spec) => [spec.kind, spec.position, spec.foods.length])).toEqual([
      ['foods', 5, 40],
      ['foods', 6, 40],
      ['foods', 7, 5],
    ])
  })

  it('foodsPrompt no lleva el documento y lista los nombres con sus unidades', () => {
    const [spec] = planFoodChunks([{ name: 'Kéfir', units: ['vaso'] }, { name: 'Quinoa', units: [] }], 3)
    const prompt = foodsPrompt(spec, [{ name: 'Kéfir', units: ['vaso'] }, { name: 'Quinoa', units: [] }])
    expect(prompt).toContain('alimentos_nuevos')
    expect(prompt).toContain('- Kéfir (unidades: vaso)')
    expect(prompt).toContain('- Quinoa')
    expect(prompt).toContain('`tipo_principal`')
    expect(prompt).not.toContain('DIETA (texto extraído')
    expect(promptFits(prompt)).toBe(true)
  })

  it('parseChunkAnswer de foods se queda con los pedidos y no falla por los que faltan', () => {
    const [spec] = planFoodChunks([{ name: 'Kéfir', units: [] }, { name: 'Quinoa', units: [] }], 3)
    const answer = JSON.stringify({ alimentos_nuevos: [declared('Kefir'), declared('Sobrante')] })
    const result = parseChunkAnswer(spec, outline([]), answer)
    if (!result.ok) throw new Error('debería valer')
    expect(result.part.alimentos_nuevos.map((item) => item.nombre)).toEqual(['Kefir'])
    expect(result.part.comidas).toEqual([])
  })

  it('el trozo foods inválido falla como cualquier otro (el conductor decide qué hacer)', () => {
    const [spec] = planFoodChunks([{ name: 'Kéfir', units: [] }], 3)
    expect(parseChunkAnswer(spec, outline([]), 'no es json').ok).toBe(false)
  })
})

describe('complemento (fase 17)', () => {
  const partOf = (json: Record<string, unknown>): ChunkPart => {
    const file = dietChunkSchema.parse({ version: 1, semanas: 1, comidas: [], ...json })
    return { comidas: file.comidas, platos_nuevos: file.platos_nuevos, alimentos_nuevos: file.alimentos_nuevos, unidades_nuevas: file.unidades_nuevas }
  }
  const slotOf = (...platos: string[]) => ({
    comida: 'almuerzo',
    semana: 1,
    dia: 'lunes',
    opciones: platos.map((plato) => ({ nombre: plato, elementos: [{ plato }] })),
  })
  const foods = (count: number) => Array.from({ length: count }, (_, index) => ({ name: `Alimento ${index}`, units: [] as string[] }))
  const dishes = (count: number) => Array.from({ length: count }, (_, index) => `Plato ${index}`)

  it('readJson se exporta y lee un objeto JSON', () => {
    expect(readJson('{"a":1}')).toEqual({ ok: true, json: { a: 1 } })
    expect(readJson('[1]').ok).toBe(false)
  })

  describe('undeclaredDishes', () => {
    it('un plato solo nombrado en la semana, sin receta, sale', () => {
      expect(undeclaredDishes([partOf({ comidas: [slotOf('Hummus')] })], CATALOG)).toEqual(['Hummus'])
    })
    it('un plato con receta en alguna parte no sale', () => {
      const parts = [partOf({ comidas: [slotOf('Hummus')] }), partOf({ platos_nuevos: [{ nombre: 'hummus', ingredientes: [{ alimento: 'Lentejas', papel: 'hidrato_principal', racion_min_g: 60, racion_max_g: 90 }] }] })]
      expect(undeclaredDishes(parts, CATALOG)).toEqual([])
    })
    it('un plato del catálogo no sale (con otra grafía, acentos y mayúsculas)', () => {
      expect(undeclaredDishes([partOf({ comidas: [slotOf('LENTEJAS con verduras')] })], CATALOG)).toEqual([])
    })
    it('el repetido con otra grafía sale una vez, con la primera', () => {
      expect(undeclaredDishes([partOf({ comidas: [slotOf('Crema de calabaza', 'CREMA de calabaza')] })], CATALOG)).toEqual(['Crema de calabaza'])
    })
    it('ignora los elementos que no son un plato', () => {
      const part = partOf({ comidas: [{ ...slotOf(), opciones: [{ nombre: 'A', elementos: [{ alimento: 'Tomate', cantidad: 1 }] }] }] })
      expect(undeclaredDishes([part], CATALOG)).toEqual([])
    })
  })

  describe('complementSpecs', () => {
    it('sin platos es lo de siempre: trozos foods', () => {
      const specs = complementSpecs(foods(3), [], 5)
      expect(specs).toEqual(planFoodChunks(foods(3), 5))
      expect(specs.every((spec) => !spec.complement)).toBe(true)
    })
    it('1 plato + 3 alimentos es 1 solo trozo dishes con ambos', () => {
      const specs = complementSpecs(foods(3), ['Hummus'], 5)
      expect(specs).toHaveLength(1)
      expect(specs[0]).toMatchObject({ kind: 'dishes', complement: true, position: 5, dishes: ['Hummus'], foods: ['Alimento 0', 'Alimento 1', 'Alimento 2'] })
    })
    it('caso normal (≤ 6 platos y ≤ 40 alimentos) es una sola petición', () => {
      expect(complementSpecs(foods(FOODS_PER_CHUNK), dishes(DISHES_PER_CHUNK), 5)).toHaveLength(1)
    })
    it('nada que pedir no crea trozos', () => {
      expect(complementSpecs([], [], 5)).toEqual([])
    })
    it('7 platos + 45 alimentos son 2 trozos dishes y 1 foods; los alimentos van en el primero', () => {
      const specs = complementSpecs(foods(45), dishes(7), 5)
      expect(specs.map((spec) => [spec.kind, spec.position, spec.dishes.length, spec.foods.length])).toEqual([
        ['dishes', 5, 6, 40],
        ['dishes', 6, 1, 0],
        ['foods', 7, 0, 5],
      ])
      expect(specs.map((spec) => spec.complement === true)).toEqual([true, true, false])
    })
  })

  describe('complementPrompt y planComplement', () => {
    const missing = [{ name: 'Kéfir', units: ['vaso'] }]
    it('sin platos es el prompt de alimentos de siempre, sin documento', () => {
      const [spec] = complementSpecs(missing, [], 3)
      expect(complementPrompt(spec, missing, CATALOG, 'DOC')).toBe(foodsPrompt(spec, missing))
    })
    it('con platos lleva documento, lista de platos y alimentos con sus unidades', () => {
      const [spec] = complementSpecs(missing, ['Hummus'], 3)
      const prompt = complementPrompt(spec, missing, CATALOG, 'texto de la dieta')
      expect(prompt).toContain('PARTE: lo que falta')
      expect(prompt).toContain('- Hummus')
      expect(prompt).toContain('- Kéfir (unidades: vaso)')
      expect(prompt).toContain('cualquier otro alimento')
      expect(prompt).toContain('DIETA (texto extraído del documento):\n\ntexto de la dieta')
    })
    it('un complemento sin alimentos no pide alimentos_nuevos concretos', () => {
      const [spec] = complementSpecs([], ['Hummus'], 3)
      expect(complementPrompt(spec, [], CATALOG, 'x')).not.toContain('EXACTAMENTE estos alimentos')
    })
    it('planComplement devuelve trozos y prompts (uno por trozo)', () => {
      const plan = planComplement(missing, ['Hummus'], 3, CATALOG, 'texto')
      expect(plan?.specs).toHaveLength(1)
      expect(plan?.prompts).toHaveLength(1)
    })
    it('si el prompt con el documento no cabe, pide solo los alimentos', () => {
      const plan = planComplement(missing, ['Hummus'], 3, CATALOG, 'a'.repeat(MAX_PROMPT_CHARS))
      expect(plan?.specs.map((spec) => spec.kind)).toEqual(['foods'])
      expect(plan?.prompts.every(promptFits)).toBe(true)
    })
    it('si no hay alimentos y el documento no cabe, no hay complemento', () => {
      expect(planComplement([], ['Hummus'], 3, CATALOG, 'a'.repeat(MAX_PROMPT_CHARS))).toBeNull()
    })
  })

  describe('parseChunkAnswer de un complemento', () => {
    const [spec] = complementSpecs([{ name: 'Kéfir', units: [] }], ['Hummus', 'Crema'], 3)
    const recipe = (nombre: string) => ({ nombre, ingredientes: [{ alimento: 'Lentejas', papel: 'hidrato_principal', racion_min_g: 60, racion_max_g: 90 }] })
    const result = (json: unknown) => parseChunkAnswer(spec, outline([]), JSON.stringify(json))

    it('si falta un plato pedido no es error: se queda con el resto', () => {
      const parsed = result({ platos_nuevos: [recipe('Hummus')] })
      if (!parsed.ok) throw new Error('debería valer')
      expect(parsed.part.platos_nuevos.map((dish) => dish.nombre)).toEqual(['Hummus'])
    })
    it('descarta los platos que no se pidieron', () => {
      const parsed = result({ platos_nuevos: [recipe('Hummus'), recipe('Otro')] })
      if (!parsed.ok) throw new Error('debería valer')
      expect(parsed.part.platos_nuevos.map((dish) => dish.nombre)).toEqual(['Hummus'])
    })
    it('conserva todos los alimentos nuevos (también los de las recetas) y descarta comidas', () => {
      const declared = (nombre: string) => ({ nombre, tipo: 'otro', kcal: 10, proteina: 1, hidratos: 1, grasa: 1, tienda: 'otra', ubicacion: 'despensa', basico: false, unidades: [] })
      const parsed = result({ comidas: [slotOf('Hummus')], platos_nuevos: [recipe('Hummus')], alimentos_nuevos: [declared('Kéfir'), declared('Tahini')] })
      if (!parsed.ok) throw new Error('debería valer')
      expect(parsed.part.alimentos_nuevos.map((food) => food.nombre)).toEqual(['Kéfir', 'Tahini'])
      expect(parsed.part.comidas).toEqual([])
    })
    it('una respuesta vacía vale (todo queda vacío en la revisión); JSON roto no', () => {
      expect(result({}).ok).toBe(true)
      expect(parseChunkAnswer(spec, outline([]), 'no es json').ok).toBe(false)
    })
    it('un trozo dishes normal sigue exigiendo todas las recetas', () => {
      const normal: ChunkSpec = { kind: 'dishes', week: null, position: 3, dishes: ['Hummus'], foods: [] }
      expect(parseChunkAnswer(normal, outline([]), '{"platos_nuevos":[]}').ok).toBe(false)
    })
  })
})

describe('los «o» de un elemento en los trozos', () => {
  const part = (elementos: unknown[]) =>
    dietChunkSchema.parse({
      version: 1,
      semanas: 1,
      comidas: [{ comida: 'desayuno', opciones: [{ nombre: 'A', elementos }] }],
    })

  it('un alimento o un plato que solo sale como alternativa también se pide', () => {
    const food = part([{ alimento: 'Pan integral', alternativas: [{ alimento: 'Pan de pita', cantidad: 1, unidad: 'ud' }] }])
    expect(undeclaredFoods([food], CATALOG)).toContainEqual({ name: 'Pan de pita', units: ['ud'] })
    const dish = part([{ plato: 'Lentejas con verduras', alternativas: [{ plato: 'Pisto' }] }])
    expect(undeclaredDishes([dish], CATALOG)).toEqual(['Pisto'])
  })

  it('la unión conserva las alternativas', () => {
    const food = part([{ alimento: 'Pan integral', alternativas: [{ alimento: 'Pan de centeno' }] }])
    const merged = mergeChunks(outline([], 1), [food], CATALOG)
    expect(merged.comidas[0].opciones[0].elementos[0].alternativas).toHaveLength(1)
  })

  it('las comidas fijas no piden una opción por cada «o» de un elemento', () => {
    const prompt = chunkPrompt({ kind: 'fixed', week: null, position: 0, dishes: [], foods: [] }, outline([]), TEXT, CATALOG)
    expect(prompt).toContain('un «o» dentro de un elemento va en sus `alternativas`')
    expect(promptFits(prompt)).toBe(true)
  })
})
