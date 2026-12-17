import { describe, expect, it } from 'vitest'
import { applyFoodData, foodDataPrompt, foodDataSpecs, isBlankMacros, missingData, parseFoodDataAnswer, unitsWithoutGrams } from '@/lib/foodData'
import { emptyFoodDraft, type FoodDraft } from '@/lib/foods'

const draft = (change: Partial<FoodDraft> = {}): FoodDraft => ({ ...emptyFoodDraft(), name: 'Kéfir', ...change })
const unit = (name: string, grams = '') => ({ key: name, name, grams })

describe('missingData', () => {
  it('pide los macros de un alimento vacío y las unidades sin gramos', () => {
    expect(missingData(draft({ units: [unit('vaso'), unit('lata', '80')] }))).toEqual({ name: 'Kéfir', units: ['vaso'] })
  })
  it('null si tiene algún macro y las unidades pesan; o si no tiene nombre', () => {
    expect(missingData(draft({ kcal: '60' }))).toBeNull()
    expect(missingData(draft({ name: ' ' }))).toBeNull()
  })
  it('ayudantes de macros y unidades vacías', () => {
    expect(isBlankMacros(draft())).toBe(true)
    expect(isBlankMacros(draft({ fat: '1' }))).toBe(false)
    expect(unitsWithoutGrams(draft({ units: [unit(' '), unit('vaso')] }))).toHaveLength(1)
  })
})

describe('foodDataPrompt y specs', () => {
  it('lleva solo nombres y unidades; para Gemini añade tipo, tienda y ubicación', () => {
    const foods = [{ name: 'Kéfir', units: ['vaso'] }]
    expect(foodDataPrompt(foods, false)).toContain('- Kéfir (unidades: vaso)')
    expect(foodDataPrompt(foods, false)).not.toContain('tienda')
    expect(foodDataPrompt(foods, true)).toContain('`ubicacion`')
  })
  it('parte en lotes de 40', () => {
    const foods = Array.from({ length: 45 }, (_, index) => ({ name: `A${index}`, units: [] }))
    const specs = foodDataSpecs(foods)
    expect(specs.map((spec) => spec.foods.length)).toEqual([40, 5])
    expect(specs.every((spec) => spec.kind === 'foods')).toBe(true)
  })
})

describe('parseFoodDataAnswer', () => {
  const ok = (answer: string, names = ['Kéfir']) => {
    const parsed = parseFoodDataAnswer(answer, names)
    if (parsed.error) throw new Error(parsed.error.message)
    return parsed.data
  }
  const item = '{"nombre":"Kéfires","kcal":"61","proteina":"3,3","hidratos":4,"grasa":3.5,"unidades":[{"nombre":"Vaso","gramos":"200,5"}]}'
  it('acepta coma decimal, envoltorio o lista y la clave en singular', () => {
    const data = ok(`{"alimentos_nuevos":[${item}]}`).get('kefir')
    expect(data?.macros).toEqual({ kcal: 61, protein: 3.3, carbs: 4, fat: 3.5 })
    expect(data?.unitGrams.get('vaso')).toBe(200.5)
    expect(ok(`[${item}]`).size).toBe(1)
  })
  it('macros imposibles → null y gramos fuera de rango se descartan', () => {
    const answer =
      '{"alimentos":[{"nombre":"Kéfir","kcal":50,"proteina":60,"hidratos":60,"grasa":1,"unidades":[{"nombre":"a","gramos":0},{"nombre":"b","gramos":9999},{"nombre":"c","gramos":30}]}]}'
    const data = ok(answer).get('kefir')
    expect(data?.macros).toBeNull()
    expect([...(data?.unitGrams.keys() ?? [])]).toEqual(['c'])
  })
  it('lee una lista entre vallas de código o con texto delante', () => {
    const list = '[{"nombre":"Kéfir","kcal":61,"proteina":3.3,"hidratos":4,"grasa":3.5}]'
    const fence = '```'
    expect(ok(`${fence}json
${list}
${fence}`).get('kefir')?.macros?.kcal).toBe(61)
    expect(ok(`Aquí tienes los datos:
${list}`).get('kefir')?.macros?.kcal).toBe(61)
    expect(ok(`Aquí tienes:
${fence}json
${list}
${fence}
Espero que sirva.`).size).toBe(1)
  })
  it('descarta los macros cuyas kcal no cuadran con 4P + 4H + 9G', () => {
    const answer = '{"alimentos_nuevos":[{"nombre":"Kéfir","kcal":600,"proteina":3,"hidratos":4,"grasa":3.5,"unidades":[{"nombre":"vaso","gramos":200}]}]}'
    const data = ok(answer).get('kefir')
    expect(data?.macros).toBeNull()
    expect(data?.unitGrams.get('vaso')).toBe(200)
  })
  it('falla con JSON roto o sin nada de lo pedido', () => {
    expect(parseFoodDataAnswer('esto no es json', ['Kéfir']).error).not.toBeNull()
    const other = '{"alimentos_nuevos":[{"nombre":"Pan","kcal":1,"proteina":0,"hidratos":0,"grasa":0}]}'
    expect(parseFoodDataAnswer(other, ['Kéfir']).error?.message).toMatch(/ninguno/)
  })
})

describe('applyFoodData', () => {
  const data = { macros: { kcal: 61, protein: 3.3, carbs: 4, fat: 3.5 }, unitGrams: new Map([['vaso', 200]]) }
  it('rellena macros y gramos vacíos conservando claves e ids', () => {
    const result = applyFoodData(draft({ id: 'x', units: [unit('Vaso')] }), data)
    expect(result).toMatchObject({ macros: true, units: 1 })
    expect(result.draft).toMatchObject({ id: 'x', kcal: '61', protein: '3,3' })
    expect(result.draft.units[0]).toMatchObject({ key: 'Vaso', grams: '200' })
  })
  it('nunca pisa lo escrito', () => {
    const base = draft({ fat: '9', units: [unit('Vaso', '150')] })
    expect(applyFoodData(base, data)).toEqual({ draft: base, macros: false, units: 0 })
  })
  it('sin macros en los datos solo toca unidades', () => {
    const result = applyFoodData(draft({ units: [unit('Vaso')] }), { ...data, macros: null })
    expect(result).toMatchObject({ macros: false, units: 1 })
    expect(result.draft.kcal).toBe('')
  })
})
