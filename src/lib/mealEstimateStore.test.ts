import { beforeEach, describe, expect, it } from 'vitest'
import { EMPTY_DRAFT } from './mealEstimateDraft'
import { clearDraft, draftKey, loadDraft, saveDraft, sweepDrafts } from './mealEstimateStore'

const KEY = draftKey('u1', '2026-12-18', 'lunch')
const draft = { ...EMPTY_DRAFT, text: 'Menú del día', kcal: '900', source: 'manual' as const, panel: true }
const DAY = 24 * 60 * 60 * 1000

beforeEach(() => localStorage.clear())

describe('borrador de la estimación', () => {
  it('la clave lleva persona, día y comida', () => {
    expect(KEY).toBe('estimate:u1:2026-12-18:lunch')
  })
  it('se restaura tal cual, con el panel abierto', () => {
    saveDraft(KEY, draft)
    expect(loadDraft(KEY)).toEqual(draft)
  })
  it('sin nada guardado, null', () => {
    expect(loadDraft(KEY)).toBeNull()
  })
  it('se borra al confirmar', () => {
    saveDraft(KEY, draft)
    clearDraft(KEY)
    expect(loadDraft(KEY)).toBeNull()
  })
  it('guardar un borrador vacío lo borra', () => {
    saveDraft(KEY, draft)
    saveDraft(KEY, EMPTY_DRAFT)
    expect(localStorage.getItem(KEY)).toBeNull()
  })
  it('lo de hace más de 2 días se ignora y se limpia', () => {
    saveDraft(KEY, draft, 0)
    expect(loadDraft(KEY, 2 * DAY + 1)).toBeNull()
    expect(localStorage.getItem(KEY)).toBeNull()
  })
  it('justo a los 2 días aún vale', () => {
    saveDraft(KEY, draft, 0)
    expect(loadDraft(KEY, 2 * DAY)).toEqual(draft)
  })
  it('un valor roto se ignora y se limpia', () => {
    localStorage.setItem(KEY, '{no es json')
    expect(loadDraft(KEY)).toBeNull()
    expect(localStorage.getItem(KEY)).toBeNull()
  })
  it('completa con los valores por defecto lo que falte', () => {
    localStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now(), draft: { text: 'x' } }))
    expect(loadDraft(KEY)).toEqual({ ...EMPTY_DRAFT, text: 'x' })
  })
  it('sweepDrafts limpia lo caducado y deja lo reciente y lo ajeno', () => {
    const old = draftKey('u2', '2026-12-10', 'dinner')
    saveDraft(old, draft, 0)
    saveDraft(KEY, draft, 5 * DAY)
    localStorage.setItem('otra-cosa', '1')
    sweepDrafts(5 * DAY + 1)
    expect(localStorage.getItem(old)).toBeNull()
    expect(loadDraft(KEY, 5 * DAY + 1)).toEqual(draft)
    expect(localStorage.getItem('otra-cosa')).toBe('1')
  })
})
