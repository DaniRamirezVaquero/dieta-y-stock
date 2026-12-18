import { describe, expect, it } from 'vitest'
import { buildImportDraft, type Catalog, type ImportDraft } from './dietImport'
import { pendingItems, pendingTotal } from './dietReviewSummary'
import type { DietSummary } from './diets'
import { CATALOG, counter } from './dietTestKit'
import { dietFileSchema } from './dietSchema'
import { createMissingFoods } from './dietProblems'

function draftOf(elementos: Array<Record<string, unknown>>): ImportDraft {
  const file = dietFileSchema.parse({
    version: 1,
    semanas: 1,
    comidas: [{ comida: 'almuerzo', semana: 1, dia: 'lunes', opciones: [{ nombre: 'A', elementos }] }],
  })
  return buildImportDraft(file, CATALOG, { today: '2026-11-02', hasPreviousDiet: false, newId: counter() })
}
const other = (startsOn: string): DietSummary => ({ id: 'x', name: 'Otra', startsOn, firstMeal: 'breakfast', rotationWeeks: 1, weekShifts: [] })
const catalog: Catalog = CATALOG

describe('pendingItems', () => {
  it('sin nada pendiente no hay entradas', () => {
    const draft = draftOf([{ alimento: 'Pechuga de pollo', cantidad: 100 }])
    expect(pendingItems(draft, catalog, [])).toEqual([])
  })

  it('separa por sección, en el orden de la pantalla, y cuenta cada una', () => {
    const base = draftOf([
      { plato: 'Misterio' },
      { alimento: 'Tomate', cantidad: 1, unidad: 'rodaja' },
      { alimento: 'Pechuga pavo', cantidad: 100 },
    ])
    const draft = createMissingFoods(base, catalog, counter('n'))
    const items = pendingItems(draft, catalog, [other(draft.startsOn)])

    expect(items.map((item) => [item.key, item.count])).toEqual([
      ['validity', 1],
      ['problems', 2],
      ['foods', 1],
    ])
    expect(items.find((item) => item.key === 'problems')?.label).toBe('2 nombres por resolver')
    expect(items.find((item) => item.key === 'foods')?.label).toBe('1 alimento sin datos')
    expect(pendingTotal(items)).toBe(4)
  })

  it('la fecha libre no cuenta; la de otra dieta, sí', () => {
    const draft = draftOf([{ alimento: 'Pechuga de pollo', cantidad: 100 }])
    expect(pendingItems(draft, catalog, [other('2020-01-01')])).toEqual([])
    expect(pendingItems(draft, catalog, [other(draft.startsOn)])).toEqual([{ key: 'validity', count: 1, label: 'Fecha de inicio' }])
  })
})
