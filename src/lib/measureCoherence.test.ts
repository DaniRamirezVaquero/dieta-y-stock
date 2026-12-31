import { describe, expect, it } from 'vitest'
import { measurementIncoherence, measurementJumps } from './measureCoherence'
import type { Measurement, MeasurementDraft } from './profiles'

const draft = (over: Partial<MeasurementDraft> = {}): MeasurementDraft => ({
  measuredOn: '2026-11-14', source: 'tanita', weightKg: 82.2, bodyFatPct: 22, muscleMassKg: 60, boneMassKg: 3.1, waterPct: 55,
  visceralFat: null, deviceBmrKcal: null, waistCm: null, hipCm: null, chestCm: null, bicepsRightCm: null, bicepsLeftCm: null,
  quadRightCm: null, quadLeftCm: null, gluteCm: null, notes: null, ...over,
})
const before = (over: Partial<MeasurementDraft> = {}): Measurement => ({ ...draft({ measuredOn: '2026-11-01', ...over }), id: 'm1', userId: 'u1' })

describe('measurementIncoherence', () => {
  it('acepta una medida de báscula normal', () => {
    expect(measurementIncoherence(draft())).toBeNull()
  })

  it.each([
    [{ bodyFatPct: 75, waterPct: 85, muscleMassKg: 200 }, /suman más del 100 %/],
    [{ muscleMassKg: 200 }, /descontando grasa y hueso/],
    [{ bodyFatPct: 75, waterPct: null }, /no cabe en el peso/],
    [{ bodyFatPct: null, boneMassKg: null, muscleMassKg: 100 }, /más que el cuerpo entero/],
  ])('rechaza %o', (over, message) => {
    expect(measurementIncoherence(draft(over))).toMatch(message)
  })
})

describe('measurementJumps', () => {
  it('avisa de peso, grasa y músculo que se apartan de la medida anterior', () => {
    expect(measurementJumps(draft({ weightKg: 95, bodyFatPct: 40, muscleMassKg: 45 }), [before()])).toHaveLength(3)
  })

  it('no avisa de un cambio normal, ni con una medida vieja', () => {
    expect(measurementJumps(draft({ weightKg: 81, bodyFatPct: 21 }), [before()])).toEqual([])
    expect(measurementJumps(draft({ bodyFatPct: 40 }), [before({ measuredOn: '2026-05-01' })])).toEqual([])
  })

  it('no compara la grasa de Health Connect', () => {
    expect(measurementJumps(draft({ bodyFatPct: 40 }), [before({ source: 'health_connect' })])).toEqual([])
  })

  it('al corregir una fila no vuelve a avisar de lo que no cambia', () => {
    const current: Measurement = { ...draft({ bodyFatPct: 40 }), id: 'm2', userId: 'u1' }
    expect(measurementJumps(draft({ bodyFatPct: 40, notes: 'x' }), [before(), current], current)).toEqual([])
  })
})
