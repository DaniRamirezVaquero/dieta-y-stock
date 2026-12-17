import { describe, expect, it } from 'vitest'
import { buildDietPrompt, TEMPLATE } from './dietPrompt'
import { MAX_ALTERNATIVES, dietFileSchema, extractJson, parseDietText } from './dietSchema'
import { CATALOG } from './dietTestKit'

describe('buildDietPrompt', () => {
  it('incluye una plantilla que pasa el esquema', () => {
    expect(dietFileSchema.safeParse(TEMPLATE).success).toBe(true)
    const prompt = buildDietPrompt(CATALOG)
    expect(parseDietText(extractJson(prompt)).ok).toBe(true)
  })

  it('lista los alimentos con sus unidades y los platos del catálogo', () => {
    const prompt = buildDietPrompt(CATALOG)
    expect(prompt).toContain('- Pan integral: mini bocadillo (50 g)')
    expect(prompt).toContain('- Arroz basmati\n')
    expect(prompt).toContain('- Lentejas con verduras')
    expect(prompt).not.toContain('(ninguno todavía)')
  })

  it('avisa cuando no hay platos ni alimentos', () => {
    const prompt = buildDietPrompt({ foods: [], dishes: [] })
    expect(prompt.match(/\(ninguno todavía\)/g)).toHaveLength(2)
  })

  it('pide porcentajes para varias principales y la plantilla trae un plato con dos proteínas', () => {
    const prompt = buildDietPrompt(CATALOG)
    expect(prompt).toContain('da a cada una `porcentaje`')
    expect(prompt).toContain('huevo 40, gambas 60')
    const proteins = TEMPLATE.platos_nuevos[1].ingredientes.filter((item) => item.papel === 'proteina_principal')
    expect(proteins.map((item) => (item as { porcentaje?: number }).porcentaje)).toEqual([40, 60])
  })

  it('pide separar la receta de lo que se compra hecho en vez de un plato combinado (fase 53 A)', () => {
    const prompt = buildDietPrompt(CATALOG)
    expect(prompt).toContain('no los juntes en un plato combinado')
    expect(prompt).toContain('lo comprado es otro elemento de la misma opción')
  })

  it('pide el rango por ración de las principales y la plantilla lo trae', () => {
    const prompt = buildDietPrompt(CATALOG)
    expect(prompt).toContain('`racion_min_g` y `racion_max_g`')
    expect(prompt).toContain('en gramos en crudo (legumbres, arroz y pasta en seco)')
    expect(prompt).toContain('No los pongas en periféricos ni en básicos')
    const [protein, carb] = TEMPLATE.platos_nuevos[0].ingredientes as Array<{ racion_min_g?: number; racion_max_g?: number }>
    expect([protein.racion_min_g, protein.racion_max_g, carb.racion_min_g, carb.racion_max_g]).toEqual([100, 180, 150, 250])
  })

  it.each([
    ['las alternativas con «o» son opciones separadas', 'cada alternativa es una opción distinta del mismo bloque'],
    ['respeta el tipo exacto del alimento', 'Respeta el tipo exacto de alimento'],
    ['pan de centeno y la unidad nueva', '«Pan de centeno»'],
    ['fuera del desayuno, las bebidas sin calorías van sin cantidad', 'Fuera del desayuno, las bebidas sin calorías llevan `cantidad` null'],
    ['no se pone la bebida del desayuno', 'No pongas la bebida del desayuno'],
    ['la leche de una receta sí se pone', 'cuando es ingrediente de una receta'],
    ['un «o» dentro de un elemento va en alternativas', 'los demás en `alternativas`'],
    ['solo las alternativas de plato son opciones', 'Las alternativas de **plato**'],
    ['propone la conservación', '`conservacion` de cada alimento nuevo'],
    ['propone el tipo de ración', '`tipo_principal` de cada alimento nuevo'],
    ['dice el máximo de alternativas y qué hacer si hay más', `como mucho ${MAX_ALTERNATIVES} \`alternativas\` (si hay más y no son de un mismo grupo`],
    ['las demás listas de opciones siguen siendo opciones', 'cada una es una opción del bloque'],
    ['las alternativas son del mismo tipo', 'o todas `alimento` o todas `plato`'],
    ['un desayuno de solo bebida no se queda sin elementos', 'un único elemento «Café» con `cantidad` null'],
    ['se desglosa yema y claras', '«1 yema y 2 claras»'],
    ['el plato incluye lo que lo nombra', 'El plato contiene el alimento que lo nombra'],
    ['sin proteína principal no se inventa', 'así que no la inventes'],
    ['periféricos de ensalada en gramos', 'lechuga 50–80 g'],
    ['un grupo o una elección libre es un solo elemento', '**un solo elemento** con el genérico'],
    ['lista los genéricos con su unidad', 'Fruta (pieza), Frutos secos (puñado), Semillas (cucharada), Ensalada verde (ración), Fruta congelada (puñado)'],
    ['un alimento nombrado se usa tal cual', '**nombra** un alimento concreto'],
    ['pan de las tostadas', 'Para el pan de las tostadas usa «Pan integral»'],
    ['el limón es un básico', 'El limón (zumo o rodajas) es un básico'],
    ['no se inventan días', 'No inventes días que la dieta no tenga ni repita'],
    ['un día que repite otro se marca', 'con la `semana` y el `dia` del día original de la misma comida'],
  ])('regla: %s', (_name, text) => {
    expect(buildDietPrompt(CATALOG)).toContain(text)
  })

  it('las reglas van numeradas sin saltos y la plantilla sigue pasando el esquema', () => {
    const prompt = buildDietPrompt(CATALOG)
    const numbers = [...prompt.matchAll(/^(\d+)\. /gm)].map((match) => Number(match[1]))
    expect(numbers).toEqual(numbers.map((_, index) => index + 1))
    expect(numbers.length).toBeGreaterThanOrEqual(21)
    expect(dietFileSchema.safeParse(TEMPLATE).success).toBe(true)
  })

  it('ya no pide una opción por cada fruta', () => {
    const prompt = buildDietPrompt(CATALOG)
    expect(prompt).not.toContain('hasta 20')
    expect(prompt).not.toContain('«fruta de temporada: manzana, pera, kiwi…»')
    expect(prompt).not.toContain('«pan integral o de centeno»')
  })

  it('ya no pide la leche del café ni parte en opciones un «o» de un elemento', () => {
    const prompt = buildDietPrompt(CATALOG)
    expect(prompt).not.toContain('Si la dieta permite leche en el café')
    expect(prompt).not.toContain('«filete de ternera o de pavo»')
    // La elección dentro de una receta no cabe en `alternativas`: no se pone de ejemplo.
    expect(prompt).not.toContain('con huevo duro o pollo')
  })

  it('la plantilla trae un «o» y la conservación', () => {
    const file = dietFileSchema.parse(TEMPLATE)
    expect(file.comidas[0].opciones[0].elementos[2].alternativas.map((item) => item.alimento)).toEqual(['Yogur griego natural'])
    expect(file.alimentos_nuevos[0].conservacion).toBe('aguanta')
  })

  it('no prohíbe los días repetidos y la plantilla enseña uno', () => {
    expect(buildDietPrompt(CATALOG)).not.toContain('No añadas días que no estén en la dieta')
    const repeated = dietFileSchema.parse(TEMPLATE).comidas.filter((slot) => slot.repite)
    expect(repeated.map((slot) => [slot.semana, slot.dia, slot.repite])).toEqual([[2, 'lunes', { semana: 1, dia: 'lunes' }]])
  })

  it('lleva las reglas y no pide batidos', () => {
    const prompt = buildDietPrompt(CATALOG)
    expect(prompt).toContain('Responde solo con el JSON')
    expect(prompt).toContain('No inventes comidas')
  })
})
