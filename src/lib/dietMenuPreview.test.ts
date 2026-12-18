import { describe, expect, it } from 'vitest'
import { buildImportDraft } from './dietImport'
import { menuPreview } from './dietMenuPreview'
import { CATALOG, counter } from './dietTestKit'
import { dietFileSchema } from './dietSchema'

function draftOf(comidas: unknown[], semanas = 2) {
  const file = dietFileSchema.parse({ version: 1, semanas, comidas })
  return buildImportDraft(file, CATALOG, { today: '2026-11-02', hasPreviousDiet: false, newId: counter() })
}

describe('menuPreview', () => {
  it('ordena semana → día → comida y mete lo de todos los días en cada día', () => {
    const draft = draftOf([
      { comida: 'desayuno', opciones: [{ nombre: 'Tostada', elementos: [{ alimento: 'Pan integral', cantidad: 60 }] }] },
      { comida: 'cena', semana: 2, dia: 'martes', opciones: [{ nombre: 'Lentejas', elementos: [{ plato: 'Lentejas con verduras' }] }] },
      { comida: 'almuerzo', semana: 1, dia: 'lunes', opciones: [{ nombre: 'Pollo', elementos: [{ alimento: 'Pechuga de pollo', cantidad: 150 }] }] },
    ])
    const preview = menuPreview(draft, CATALOG)

    expect(preview.weeks.map((week) => week.week)).toEqual([1, 2])
    // Semana 1: los 7 días llevan desayuno; el lunes además almuerzo.
    expect(preview.weeks[0].days).toHaveLength(7)
    expect(preview.weeks[0].days[0].meals.map((meal) => [meal.meal, meal.daily])).toEqual([
      ['breakfast', true],
      ['lunch', false],
    ])
    expect(preview.weeks[1].days[1].meals.map((meal) => meal.meal)).toEqual(['breakfast', 'dinner'])
    expect(preview.mealsPerDay).toBe(3)
    expect(preview.optionCount).toBe(3)
  })

  it('une los «o» con «o» y no repite el nombre como detalle', () => {
    const draft = draftOf(
      [
        {
          comida: 'cena',
          semana: 1,
          dia: 'lunes',
          opciones: [
            {
              nombre: 'Cena',
              elementos: [{ alimento: 'Arroz basmati', cantidad: 80 }, { alimento: 'Tomate', cantidad: 100 }],
            },
            { nombre: 'Pechuga de pollo', elementos: [{ alimento: 'Pechuga de pollo' }] },
          ],
        },
      ],
      1,
    )
    const [meal] = menuPreview(draft, CATALOG).weeks[0].days[0].meals
    expect(meal.options[0].detail).toBe('Arroz basmati 80 g · Tomate 100 g')
    expect(meal.options[1].detail).toBe('')
  })

  it('una comida libre sale libre y sin opciones', () => {
    const draft = draftOf([{ comida: 'cena', semana: 1, dia: 'sabado', libre: true, opciones: [] }], 1)
    const [meal] = menuPreview(draft, CATALOG).weeks[0].days[0].meals
    expect(meal).toMatchObject({ meal: 'dinner', free: true, options: [] })
  })
})
