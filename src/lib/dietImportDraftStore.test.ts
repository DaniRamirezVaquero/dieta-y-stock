import { beforeEach, describe, expect, it } from 'vitest'
import type { ImportDraft } from '@/lib/dietImport'
import { clearStoredDraft, readStoredDraft, storeDraft } from '@/lib/dietImportDraftStore'

const draft: ImportDraft = {
  name: 'Dieta',
  startsOn: '2026-12-21',
  firstMeal: 'breakfast',
  rotationWeeks: 2,
  breakfastDrink: null,
  newFoods: [],
  newUnits: [],
  newDishes: [],
  reusedDishIds: [],
  slots: [],
}
const NOW = new Date('2026-12-19T10:00:00Z')

describe('dietImportDraftStore', () => {
  beforeEach(() => localStorage.clear())

  it('guarda y recupera el borrador con su texto y su fecha', () => {
    storeDraft('{"dieta":1}', draft, true, NOW)
    expect(readStoredDraft(NOW.getTime())).toEqual({ savedAt: NOW.toISOString(), text: '{"dieta":1}', draft, edited: true })
  })

  it('conserva el título y las semanas que traía el fichero (mejora 63)', () => {
    storeDraft('x', { ...draft, rotationWeeks: 1, fileTitle: 'Volumen', fileWeeks: 2 }, true, NOW)
    expect(readStoredDraft(NOW.getTime())?.draft).toMatchObject({ rotationWeeks: 1, fileTitle: 'Volumen', fileWeeks: 2 })
  })

  it('sin nada guardado devuelve null', () => expect(readStoredDraft()).toBeNull())

  it('descarta lo que pasa de dos semanas', () => {
    storeDraft('x', draft, false, NOW)
    expect(readStoredDraft(NOW.getTime() + 15 * 24 * 60 * 60 * 1000)).toBeNull()
    expect(readStoredDraft(NOW.getTime() + 13 * 24 * 60 * 60 * 1000)).not.toBeNull()
  })

  it('descarta lo que no tiene la forma de un borrador o no es JSON', () => {
    localStorage.setItem('diet-import-draft', 'no json')
    expect(readStoredDraft()).toBeNull()
    localStorage.setItem('diet-import-draft', JSON.stringify({ savedAt: NOW.toISOString(), text: '', draft: { name: 'x' } }))
    expect(readStoredDraft(NOW.getTime())).toBeNull()
    localStorage.setItem('diet-import-draft', JSON.stringify({ savedAt: 'ayer', text: '', draft }))
    expect(readStoredDraft(NOW.getTime())).toBeNull()
  })

  it('clearStoredDraft lo borra', () => {
    storeDraft('x', draft, false, NOW)
    clearStoredDraft()
    expect(readStoredDraft(NOW.getTime())).toBeNull()
  })
})
