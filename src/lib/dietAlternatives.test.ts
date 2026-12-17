import { describe, expect, it } from 'vitest'
import { alternativeLines } from './dietAlternatives'
import { buildImportDraft } from './dietImport'
import { dietFileSchema } from './dietSchema'
import { CATALOG, counter } from './dietTestKit'

function draft(elementos: unknown[], days: string[] = ['lunes']) {
  const file = dietFileSchema.parse({
    version: 1,
    semanas: 1,
    comidas: days.map((dia) => ({ comida: 'desayuno', semana: 1, dia, opciones: [{ nombre: 'A', elementos }] })),
  })
  return buildImportDraft(file, CATALOG, { today: '2026-11-01', hasPreviousDiet: false, newId: counter() })
}

describe('alternativeLines', () => {
  it('una frase por «o», con la cantidad de cada alternativa', () => {
    const built = draft([
      { alimento: 'Pan integral', cantidad: 1, unidad: 'tostada', alternativas: [{ alimento: 'Arroz basmati', cantidad: 40 }] },
      { alimento: 'Tomate' },
      { plato: 'Lentejas con verduras', alternativas: [{ plato: 'Pisto' }] },
    ])
    expect(alternativeLines(built, CATALOG)).toEqual([
      { context: 'Desayuno · A', text: 'Pan integral 1 tostada o Arroz basmati 40 g' },
      { context: 'Desayuno · A', text: 'Lentejas con verduras o Pisto' },
    ])
  })

  it('no repite el mismo «o» de varios días en la misma opción', () => {
    const built = draft([{ alimento: 'Tomate', alternativas: [{ alimento: 'Pan integral' }] }], ['lunes', 'martes'])
    expect(alternativeLines(built, CATALOG)).toEqual([{ context: 'Desayuno · A', text: 'Tomate o Pan integral' }])
  })

  it('sin «o», nada', () => {
    expect(alternativeLines(draft([{ alimento: 'Tomate' }]), CATALOG)).toEqual([])
  })
})
