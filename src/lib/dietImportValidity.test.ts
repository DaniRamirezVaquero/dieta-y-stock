import { describe, expect, it } from 'vitest'
import { droppedWeeksWarning, proposedDietName, validityLine, withProposedName } from './dietImportValidity'
import type { RotationWeek } from './dietLabels'

const base = { startsOn: '2026-12-14', rotationWeeks: 2 as RotationWeek, fileTitle: '' }

describe('validityLine', () => {
  it('con dieta anterior y empezando en la cena', () => {
    expect(validityLine('2026-12-14', 'dinner', true)).toBe('Empieza el lunes 14 en la cena; el resto del lunes sigue con la dieta anterior.')
  })
  it('empezando antes de la cena no llama «resto» a lo anterior', () => {
    expect(validityLine('2026-12-14', 'lunch', true)).toBe('Empieza el lunes 14 en el almuerzo; lo anterior del lunes sigue con la dieta anterior.')
  })
  it('en el desayuno o sin dieta anterior se queda en la primera parte', () => {
    expect(validityLine('2026-12-14', 'breakfast', true)).toBe('Empieza el lunes 14 en el desayuno.')
    expect(validityLine('2026-12-14', 'dinner', false)).toBe('Empieza el lunes 14 en la cena.')
  })
  it('sin fecha no dice nada', () => expect(validityLine('', 'dinner', true)).toBeNull())
})

describe('proposedDietName', () => {
  it('lleva el rango de un ciclo completo', () => {
    expect(proposedDietName(base)).toBe('Dieta 14 dic – 27 dic')
    expect(proposedDietName({ ...base, fileTitle: 'Volumen' })).toBe('Volumen · 14 dic – 27 dic')
  })
  it('con año si cruza de año', () => {
    expect(proposedDietName({ ...base, startsOn: '2026-12-28' })).toBe('Dieta 28 dic 2026 – 10 ene 2027')
  })
  it('recorta un título largo para no pasar de 80', () => {
    const name = proposedDietName({ ...base, fileTitle: 'x'.repeat(100) })
    expect(name).toHaveLength(80)
    expect(name?.endsWith(' · 14 dic – 27 dic')).toBe(true)
  })
  it('se rehace mientras no se toque y respeta lo escrito', () => {
    const draft = { ...base, name: 'Dieta 14 dic – 27 dic' }
    expect(withProposedName(draft, { ...draft, rotationWeeks: 1 }).name).toBe('Dieta 14 dic – 20 dic')
    const edited = { ...draft, name: 'La mía' }
    expect(withProposedName(edited, { ...edited, startsOn: '2026-12-21' }).name).toBe('La mía')
  })
})

describe('droppedWeeksWarning', () => {
  it('dice qué semanas se pierden', () => {
    expect(droppedWeeksWarning(2, 1)).toBe('La dieta trae 2 semanas; con 1, la semana 2 no se usará.')
    expect(droppedWeeksWarning(4, 1)).toBe('La dieta trae 4 semanas; con 1, las semanas 2, 3 y 4 no se usarán.')
  })
  it('no avisa al igualar o subir, ni sin el dato', () => {
    expect(droppedWeeksWarning(2, 2)).toBeNull()
    expect(droppedWeeksWarning(2, 3)).toBeNull()
    expect(droppedWeeksWarning(undefined, 1)).toBeNull()
  })
})
