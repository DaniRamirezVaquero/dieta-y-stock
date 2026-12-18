import { describe, expect, it } from 'vitest'
import { buildImportDraft } from './dietImport'
import { problemContext, problemPlaces } from './dietProblemContext'
import { findProblems } from './dietProblems'
import { CATALOG, counter } from './dietTestKit'
import { dietFileSchema } from './dietSchema'

const block = (comida: string, semana: number, dia: string, elementos: unknown[]) => ({
  comida,
  semana,
  dia,
  opciones: [{ nombre: 'A', elementos }],
})

function draftOf(comidas: unknown[], semanas = 2) {
  const file = dietFileSchema.parse({ version: 1, semanas, comidas })
  return buildImportDraft(file, CATALOG, { today: '2026-11-02', hasPreviousDiet: false, newId: counter() })
}

describe('problemContext', () => {
  it('dice la primera comida donde aparece y cuántos sitios más', () => {
    const draft = draftOf([
      block('cena', 1, 'lunes', [{ plato: 'Misterio' }]),
      block('almuerzo', 1, 'martes', [{ plato: 'misterio' }]),
      block('almuerzo', 2, 'jueves', [{ plato: 'Misterio' }]),
    ])
    const [problem] = findProblems(draft, CATALOG)
    expect(problemContext(draft, problem)).toBe('Sale en semana 1 · lunes · cena, y en 2 sitios más')
  })

  it('sin sitios de más lo dice en singular y sin «y en»; con una sola semana no nombra la semana', () => {
    const draft = draftOf([block('cena', 1, 'viernes', [{ alimento: 'Pechuga pavo', cantidad: 100 }])], 1)
    const [problem] = findProblems(draft, CATALOG)
    expect(problemContext(draft, problem)).toBe('Sale en viernes · cena')
  })

  it('un bloque de todos los días no lleva día', () => {
    const file = dietFileSchema.parse({
      version: 1,
      semanas: 1,
      comidas: [{ comida: 'desayuno', opciones: [{ nombre: 'A', elementos: [{ plato: 'Misterio' }] }] }],
    })
    const draft = buildImportDraft(file, CATALOG, { today: '2026-11-02', hasPreviousDiet: false, newId: counter() })
    const [problem] = findProblems(draft, CATALOG)
    expect(problemPlaces(draft, problem)).toEqual(['todos los días · desayuno'])
  })

  it('una unidad que el alimento no tiene sale donde la usa la dieta', () => {
    const draft = draftOf([block('almuerzo', 2, 'sábado', [{ alimento: 'Tomate', cantidad: 1, unidad: 'rodaja' }])])
    const [problem] = findProblems(draft, CATALOG)
    expect(problem.kind).toBe('unit')
    expect(problemContext(draft, problem)).toBe('Sale en semana 2 · sábado · almuerzo')
  })
})
