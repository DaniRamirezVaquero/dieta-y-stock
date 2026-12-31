import { describe, expect, it } from 'vitest'
import {
  addSparePack,
  dayText,
  draftFromProposal,
  draftsToSave,
  gramsOf,
  packedGrams,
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
  spareGrams,
  spareOf,
  spreadSpare,
  toPackInputs,
  visibleDrafts,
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

  it('se manda a add_stock con comida y corte, o sin ellos y con la etiqueta', () => {
    expect(toPackInputs(addSparePack(draftFromProposal(PROPOSAL), 1000))).toEqual([
      { grams: 350, mealDate: '2026-12-22', meal: 'lunch', cut: 'en filetes' },
      { grams: 400, mealDate: '2026-12-23', meal: 'dinner', cut: null },
      { grams: 250, mealDate: null, meal: null, cut: 'Restos' },
    ])
  })
})

describe('lo que sobra', () => {
  const drafts = (...grams: number[]) =>
    draftFromProposal(grams.map((value) => ({ ...PROPOSAL[1], grams: value })))
  const weights = (list: ReturnType<typeof drafts>) => list.map(gramsOf)

  it('reparte en proporción: 60 g en 400 y 300 quedan en 434 y 326', () => {
    expect(weights(spreadSpare(drafts(400, 300), 760))).toEqual([434, 326])
  })

  it('la suma siempre es exacta, también con decimales', () => {
    for (const bought of [761, 760.5, 701.25, 873.33]) {
      expect(packedGrams(spreadSpare(drafts(400, 300), bought))).toBe(bought)
      expect(packedGrams(spreadSpare(drafts(100.1, 100.1, 100.1), bought))).toBe(bought)
      expect(packedGrams(draftsToSave(drafts(400, 300), bought))).toBe(bought)
    }
  })

  it('hasta un cuarto de lo repartido se pregunta; por encima, paquete «Restos»', () => {
    expect(spareOf(drafts(400, 400), 1000)).toEqual({ kind: 'ask', grams: 200 })
    expect(spareOf(drafts(400, 400), 1000.01)).toEqual({ kind: 'pack', grams: 200.01 })
    expect(visibleDrafts(drafts(400, 400), 1000)).toHaveLength(2)
    expect(weights(visibleDrafts(drafts(400, 400), 1100))).toEqual([400, 400, 300])
  })

  it('con un «Restos» guardado se pregunta, sin pisar su peso, y se le suma a él', () => {
    const saved = setGrams(addSparePack(drafts(400, 300), 1000), 'free-1', '3')
    expect(spareOf(saved, 1000)).toEqual({ kind: 'ask', grams: 297 })
    expect(visibleDrafts(saved, 1000)).toBe(saved)
    expect(weights(addSparePack(saved, 1000))).toEqual([400, 300, 300])
    expect(weights(spreadSpare(saved, 1000))).toEqual([570, 427, 3])
    expect(removeDraft(saved, 'free-1')).toHaveLength(2)
    expect(isChanged(saved[2])).toBe(false)
  })

  it('sin contestar, lo que sobra se guarda en su paquete', () => {
    expect(weights(draftsToSave(drafts(400, 300), 760))).toEqual([400, 300, 60])
  })

  it('un pico de menos de 1 g va al último paquete, sin preguntar', () => {
    expect(spareOf(drafts(400, 300), 700.4)).toEqual({ kind: 'none' })
    expect(weights(draftsToSave(drafts(400, 300), 700.4))).toEqual([400, 300.4])
  })

  it('con un peso sin escribir o de más no se dice ni se toca nada', () => {
    const invalid = setGrams(drafts(400, 300), 'pack-0', '')
    expect(spareOf(invalid, 1000)).toEqual({ kind: 'none' })
    expect(draftsToSave(invalid, 1000)).toBe(invalid)
    expect(spareOf(drafts(400, 300), 600)).toEqual({ kind: 'none' })
    expect(weights(draftsToSave(drafts(400, 300), 600))).toEqual([400, 300])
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
