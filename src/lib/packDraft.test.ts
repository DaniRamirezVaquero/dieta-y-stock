import { describe, expect, it } from 'vitest'
import {
  addFreeDraft,
  dayText,
  draftFromProposal,
  freeNumbers,
  hasInvalidWeight,
  isChanged,
  mealText,
  numberRanges,
  packsAreValid,
  packsSummary,
  removeDraft,
  resetGrams,
  setGrams,
  setLabel,
  spareGrams,
  toPackInputs,
} from './packDraft'
import type { ProposedPack } from './packProposal'

const PROPOSAL: ProposedPack[] = [
  { mealDate: '2026-12-22', meal: 'lunch', cut: 'en filetes', grams: 350, dishName: 'Lentejas con pollo' },
  { mealDate: '2026-12-23', meal: 'dinner', cut: null, grams: 400, dishName: null },
]

describe('borradores de paquetes', () => {
  it('nace de la propuesta, con el peso propuesto como texto y sin cambios', () => {
    const drafts = draftFromProposal(PROPOSAL)
    expect(drafts.map((draft) => draft.grams)).toEqual(['350', '400'])
    expect(drafts.some(isChanged)).toBe(false)
    expect(spareGrams(drafts, 1000)).toBe(250)
  })

  it('un peso distinto cuenta como cambiado, y volver al propuesto lo deshace', () => {
    const drafts = setGrams(draftFromProposal(PROPOSAL), 'pack-1', '388,5')
    expect(isChanged(drafts[1])).toBe(true)
    expect(spareGrams(drafts, 1000)).toBe(261.5)
    expect(isChanged(resetGrams(drafts, 'pack-1')[1])).toBe(false)
  })

  it('un peso vacío, cero o negativo no vale; pasarse de lo comprado tampoco', () => {
    const drafts = draftFromProposal(PROPOSAL)
    expect(packsAreValid(drafts, 750)).toBe(true)
    expect(packsAreValid(drafts, 749)).toBe(false)
    for (const text of ['', '0', '-5', 'abc']) {
      expect(hasInvalidWeight(setGrams(drafts, 'pack-0', text))).toBe(true)
    }
  })

  it('un paquete sin comida lleva lo que sobra, solo si sobra al menos 50 g, y se puede quitar', () => {
    const drafts = draftFromProposal(PROPOSAL)
    expect(addFreeDraft(drafts, 790)).toBe(drafts)
    const added = addFreeDraft(drafts, 1000)
    expect(added[2]).toMatchObject({ proposal: null, grams: '250' })
    expect(addFreeDraft(added, 1500)[3].key).not.toBe(added[2].key)
    expect(removeDraft(added, added[2].key)).toHaveLength(2)
    expect(isChanged(added[2])).toBe(false)
  })

  it('la etiqueta se corta a 24 caracteres', () => {
    const [, , free] = [...draftFromProposal(PROPOSAL), ...addFreeDraft(draftFromProposal(PROPOSAL), 1000).slice(2)]
    expect(setLabel([free], free.key, 'x'.repeat(40))[0].label).toHaveLength(24)
  })

  it('se manda a add_stock con comida y corte, o sin ellos y con la etiqueta', () => {
    const withFree = setLabel(addFreeDraft(draftFromProposal(PROPOSAL), 1000), 'free-1', '  Niño ')
    expect(toPackInputs(withFree)).toEqual([
      { grams: 350, mealDate: '2026-12-22', meal: 'lunch', cut: 'en filetes' },
      { grams: 400, mealDate: '2026-12-23', meal: 'dinner', cut: null },
      { grams: 250, mealDate: null, meal: null, cut: 'Niño' },
    ])
    expect(toPackInputs(setLabel(withFree, 'free-1', ' '))[2].cut).toBeNull()
  })
})

describe('números y textos', () => {
  it('reparte los números más bajos libres, reutilizando huecos', () => {
    expect(freeNumbers([], 3)).toEqual([1, 2, 3])
    expect(freeNumbers([1, 2, 4], 3)).toEqual([3, 5, 6])
    expect(freeNumbers([1], 0)).toEqual([])
  })

  it('agrupa los números en tramos', () => {
    expect(numberRanges([3])).toBe('3')
    expect(numberRanges([3, 4, 5, 6, 7])).toBe('3–7')
    expect(numberRanges([2, 3, 5])).toBe('2–3, 5')
  })

  it('el resumen dice cuántos y, si los hay, cuántos se pesaron distinto', () => {
    const drafts = draftFromProposal(PROPOSAL)
    expect(packsSummary(drafts, [3, 4])).toBe('2 paquetes (nº 3–4) · confirma los pesos')
    expect(packsSummary(drafts.slice(0, 1), [7])).toBe('1 paquete (nº 7) · confirma los pesos')
    expect(packsSummary(setGrams(drafts, 'pack-0', '340'), [3, 4])).toBe('2 paquetes (nº 3–4) · 1 pesado distinto')
    expect(packsSummary(setGrams(setGrams(drafts, 'pack-0', '1'), 'pack-1', '2'), [3, 4])).toContain('2 pesados distintos')
  })

  it('la comida lleva su día corto', () => {
    expect(dayText('2026-12-22')).toBe('mar 22')
    expect(mealText(PROPOSAL[1])).toBe('Cena · mié 23')
  })
})
