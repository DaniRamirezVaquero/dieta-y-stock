import { describe, expect, it } from 'vitest'
import { parsePastedEstimate, UNRECOGNIZED_ANSWER } from './mealEstimateAnswer'

const json = '{ "descripcion": "Arroz con bogavante", "kcal": 780, "protein": 42, "carbs": 90, "fat": 25 }'
const macros = { kcal: 780, protein: 42, carbs: 90, fat: 25 }

describe('parsePastedEstimate', () => {
  it('JSON limpio', () => {
    expect(parsePastedEstimate(json).data).toEqual({ macros, description: 'Arroz con bogavante' })
  })
  it('con texto alrededor', () => {
    expect(parsePastedEstimate(`Claro, aquí tienes:\n${json}\nEspero que ayude.`).data?.macros).toEqual(macros)
  })
  it('en un bloque de código', () => {
    expect(parsePastedEstimate('```json\n' + json + '\n```').data?.macros).toEqual(macros)
  })
  it('con coma decimal, suelta o entre comillas', () => {
    expect(parsePastedEstimate('{"kcal": 780, "protein": 42,5, "carbs": "90,5", "fat": 25}').data?.macros).toEqual({
      kcal: 780,
      protein: 42.5,
      carbs: 90.5,
      fat: 25,
    })
  })
  it('sin descripción', () => {
    expect(parsePastedEstimate('{"kcal": 780, "protein": 42, "carbs": 90, "fat": 25}').data?.description).toBeNull()
  })
  it('recorta la descripción a 500', () => {
    const long = JSON.stringify({ ...macros, descripcion: `  ${'a'.repeat(600)} ` })
    expect(parsePastedEstimate(long).data?.description).toHaveLength(500)
  })
  it.each([
    ['sin JSON', 'No sé qué comió'],
    ['JSON roto', '{"kcal": 780,'],
    ['una lista', '[1, 2]'],
    ['kcal incoherentes con los macros', '{"kcal": 3000, "protein": 10, "carbs": 10, "fat": 10}'],
    ['falta un campo', '{"kcal": 780, "protein": 42, "carbs": 90}'],
    ['todo a cero', '{"kcal": 0, "protein": 0, "carbs": 0, "fat": 0}'],
    ['texto en un número', '{"kcal": "mucho", "protein": 42, "carbs": 90, "fat": 25}'],
  ])('%s: error en español y nada aplicado', (_caso, raw) => {
    const result = parsePastedEstimate(raw)
    expect(result.data).toBeNull()
    expect(result.error?.message).toBe(UNRECOGNIZED_ANSWER)
  })
})
