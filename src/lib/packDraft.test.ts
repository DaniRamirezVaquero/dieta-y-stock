import { describe, expect, it } from 'vitest'
import {
  canSpread,
  dayText,
  draftFromProposal,
  draftsToSave,
  fitTotal,
  freeNumbers,
  mealText,
  numberRanges,
  packedGrams,
  packsSummary,
  setPack,
  spareGrams,
  spreadSpare,
  toPackInputs,
  weekdayText,
  type DraftPack,
} from './packDraft'
import type { ProposedPack } from './packProposal'

const meal = (grams: number, mealDate = '2027-01-01'): ProposedPack => ({
  mealDate,
  meal: 'lunch',
  cut: null,
  grams,
  dishName: 'Lentejas con pollo',
  wanted: grams,
})
const drafts = (...grams: number[]) => draftFromProposal(grams.map((value) => meal(value)))
const weights = (list: DraftPack[]) => list.map((draft) => draft.grams)

describe('un paquete contra el sobrante', () => {
  it('subirlo tira del sobrante y bajarlo lo devuelve, sin tocar a los demás', () => {
    const up = setPack(drafts(240, 280), 'pack-0', 300, 610)
    expect(weights(up.drafts)).toEqual([300, 280])
    expect(spareGrams(up.drafts, 610)).toBe(30)
    expect(up.capped).toBe(false)
    expect(spareGrams(setPack(up.drafts, 'pack-0', 240, 610).drafts, 610)).toBe(90)
  })

  it('se queda en el tope: su peso más el sobrante', () => {
    const top = setPack(drafts(240, 280), 'pack-0', 400, 610)
    expect(weights(top.drafts)).toEqual([330, 280])
    expect(top.capped).toBe(true)
  })

  it('a cero pasa entero al sobrante y no se guarda', () => {
    const zero = setPack(drafts(240, 280, 90), 'pack-2', 0, 610).drafts
    expect(spareGrams(zero, 610)).toBe(90)
    expect(draftsToSave(zero, 610).map((pack) => [pack.grams, pack.proposal === null])).toEqual([
      [240, false],
      [280, false],
      [90, true],
    ])
  })
})

describe('corregir el total', () => {
  it('subirlo va entero al sobrante', () => {
    expect(fitTotal(drafts(240, 280), 680)).toEqual({ drafts: drafts(240, 280), trimmed: {} })
    expect(spareGrams(drafts(240, 280), 680)).toBe(160)
  })

  it('bajarlo gasta primero el sobrante y después recorta desde el último', () => {
    expect(fitTotal(drafts(240, 280), 550).trimmed).toEqual({})
    const cut = fitTotal(drafts(240, 280), 480)
    expect(weights(cut.drafts)).toEqual([240, 240])
    expect(cut.trimmed).toEqual({ 'pack-1': 280 })
    const deep = fitTotal(drafts(240, 280), 100)
    expect(weights(deep.drafts)).toEqual([100, 0])
    expect(deep.trimmed).toEqual({ 'pack-0': 240, 'pack-1': 280 })
  })

  it('la suma siempre cuadra, también con decimales', () => {
    for (const total of [0, 100.5, 520, 701.25, 873.33]) {
      const fitted = fitTotal(drafts(240.1, 280), total).drafts
      expect(packedGrams(fitted) + spareGrams(fitted, total)).toBeCloseTo(total, 2)
    }
  })
})

describe('el sobrante', () => {
  it('se ofrece repartirlo hasta un cuarto de lo repartido, si queda algún paquete', () => {
    expect(canSpread(drafts(400, 400), 1000)).toBe(true)
    expect(canSpread(drafts(400, 400), 1000.01)).toBe(false)
    expect(canSpread(drafts(0, 0), 90)).toBe(false)
  })

  it('se reparte en proporción, sin contar los de 0, y la suma es exacta', () => {
    expect(weights(spreadSpare(drafts(400, 0, 300), 760))).toEqual([434, 0, 326])
    for (const total of [761, 760.5, 873.33]) expect(packedGrams(spreadSpare(drafts(100.1, 100.1, 100.1), total))).toBe(total)
  })

  it('se guarda tal cual, sin mínimo, y se manda sin comida y como «Sobrante»', () => {
    expect(toPackInputs(draftsToSave(drafts(400, 300), 730))).toEqual([
      { grams: 400, mealDate: '2027-01-01', meal: 'lunch', cut: null },
      { grams: 300, mealDate: '2027-01-01', meal: 'lunch', cut: null },
      { grams: 30, mealDate: null, meal: null, cut: 'Sobrante' },
    ])
  })

  it('un pico de menos de 1 g va al último paquete', () => {
    expect(draftsToSave(drafts(400, 300), 700.4).map((pack) => pack.grams)).toEqual([400, 300.4])
  })

  it('con todo a cero, todo lo comprado es sobrante; sin nada, no hay paquetes', () => {
    expect(draftsToSave(drafts(0, 0), 610)).toEqual([{ grams: 610, proposal: null }])
    expect(draftsToSave(drafts(0, 0), 0)).toEqual([])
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

  it('el resumen cuenta los paquetes con peso y dice si hay sobrante', () => {
    expect(packsSummary(drafts(240, 280), 610, [3, 4, 5])).toBe('2 paquetes y sobrante (nº 3–5)')
    expect(packsSummary(drafts(240, 0), 240, [7])).toBe('1 paquete (nº 7)')
    expect(packsSummary(drafts(0, 0), 610, [3])).toBe('Todo es sobrante (nº 3)')
    expect(packsSummary(drafts(0), 0, [])).toBe('Todo es sobrante')
  })

  it('la comida lleva su día corto', () => {
    expect(dayText('2026-12-22')).toBe('mar 22')
    expect(weekdayText('2027-01-02')).toBe('sábado')
    expect(mealText({ meal: 'dinner', mealDate: '2026-12-23' })).toBe('Cena · mié 23')
  })
})
