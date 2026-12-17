import { describe, expect, it } from 'vitest'
import { answerForFake, FAKE_DISH, FAKE_EXTRA_DISH } from './fakeAnswers.ts'

type Dish = { nombre: string; ingredientes: unknown[] }

describe('answerForFake', () => {
  it('la semana usa un plato que el índice no lista, para probar el trozo final de complementos', () => {
    const outline = JSON.parse(answerForFake('outline')) as { platos: string[] }
    const week = JSON.parse(answerForFake('week')) as { comidas: { opciones: { elementos: { plato?: string }[] }[] }[] }
    const used = week.comidas.flatMap((slot) => slot.opciones.flatMap((option) => option.elementos.map((item) => item.plato)))
    expect(outline.platos).toEqual([FAKE_DISH])
    expect(used).toContain(FAKE_DISH)
    expect(used).toContain(FAKE_EXTRA_DISH)
    expect(outline.platos).not.toContain(FAKE_EXTRA_DISH)
  })

  it('la respuesta de recetas trae la del plato extra además de la del índice', () => {
    const { platos_nuevos } = JSON.parse(answerForFake('dishes')) as { platos_nuevos: Dish[] }
    expect(platos_nuevos.map((dish) => dish.nombre)).toEqual([FAKE_DISH, FAKE_EXTRA_DISH])
    expect(platos_nuevos.every((dish) => dish.ingredientes.length > 0)).toBe(true)
  })

  it('cada tipo da JSON válido', () => {
    for (const kind of ['outline', 'fixed', 'week', 'foods', 'dishes'] as const) expect(() => JSON.parse(answerForFake(kind))).not.toThrow()
  })
})

describe('answerForFake: lo que añade la fase 27', () => {
  it('la semana trae una cena que repite la del lunes', () => {
    const { comidas } = JSON.parse(answerForFake('week')) as { comidas: { dia: string; repite?: unknown }[] }
    expect(comidas.filter((slot) => slot.repite)).toMatchObject([{ dia: 'martes', repite: { semana: 1, dia: 'lunes' } }])
  })
})

describe('answerForFake: lo que añade la fase 21', () => {
  it('las comidas fijas traen un «o» y los alimentos, su conservación', () => {
    const fixed = JSON.parse(answerForFake('fixed')) as { comidas: { opciones: { elementos: { alternativas?: unknown[] }[] }[] }[] }
    expect(fixed.comidas[0].opciones[0].elementos[0].alternativas).toHaveLength(1)
    const foods = JSON.parse(answerForFake('foods')) as { alimentos_nuevos: { conservacion?: string }[] }
    expect(foods.alimentos_nuevos[0].conservacion).toBe('semanal')
  })
})
