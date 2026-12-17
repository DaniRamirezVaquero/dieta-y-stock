import { describe, expect, it } from 'vitest'
import { activityFromTotals, localDay, measurementsFromSamples } from './healthData'

const at = (day: string, hour: number) => new Date(`${day}T${String(hour).padStart(2, '0')}:00:00`).toISOString()
const TODAY = '2026-11-14'

describe('localDay', () => {
  it('usa el día local, no el UTC', () => {
    expect(localDay(new Date(2026, 9, 27, 0, 30).toISOString())).toBe('2026-10-27')
  })
})

describe('measurementsFromSamples', () => {
  it('con varios pesos el mismo día se queda con el último, con su grasa', () => {
    const result = measurementsFromSamples(
      [
        { value: 82.4, startDate: at('2026-11-10', 21) },
        { value: 81.9, startDate: at('2026-11-10', 8) },
      ],
      [
        { value: 18.2, startDate: at('2026-11-10', 21) },
        { value: 19, startDate: at('2026-11-10', 8) },
      ],
      TODAY,
    )
    expect(result).toEqual([{ measuredOn: '2026-11-10', weightKg: 82.4, bodyFatPct: 18.2 }])
  })

  it('la grasa de otro día no se asigna', () => {
    const result = measurementsFromSamples(
      [{ value: 80, startDate: at('2026-11-10', 8) }],
      [{ value: 20, startDate: at('2026-11-11', 8) }],
      TODAY,
    )
    expect(result).toEqual([{ measuredOn: '2026-11-10', weightKg: 80, bodyFatPct: null }])
  })

  it('descarta pesos fuera de rango, grasas en fracción y días futuros; redondea', () => {
    const result = measurementsFromSamples(
      [
        { value: 400, startDate: at('2026-11-09', 8) },
        { value: 80.123456, startDate: at('2026-11-10', 8) },
        { value: 70, startDate: at('2026-11-20', 8) },
      ],
      [{ value: 0.18, startDate: at('2026-11-10', 8) }],
      TODAY,
    )
    expect(result).toEqual([{ measuredOn: '2026-11-10', weightKg: 80.12, bodyFatPct: null }])
  })

  it('acepta muestras desordenadas y devuelve los días en orden; la de hoy cuenta', () => {
    const result = measurementsFromSamples(
      [
        { value: 81, startDate: at(TODAY, 7) },
        { value: 80, startDate: at('2026-11-01', 7) },
      ],
      [{ value: 18.44, startDate: at(TODAY, 7) }],
      TODAY,
    )
    expect(result.map((m) => m.measuredOn)).toEqual(['2026-11-01', TODAY])
    expect(result[1].bodyFatPct).toBe(18.4)
  })
})

describe('activityFromTotals', () => {
  it('une los tres tipos por día y excluye hoy y lo anterior a 30 días', () => {
    const result = activityFromTotals(
      [
        { day: '2026-11-10', value: 420.4 },
        { day: TODAY, value: 100 },
        { day: '2026-09-01', value: 5 },
      ],
      [{ day: '2026-11-10', value: 2300 }],
      [
        { day: '2026-11-10', value: 8000 },
        { day: '2026-11-11', value: 5000 },
      ],
      TODAY,
    )
    expect(result).toEqual([
      { day: '2026-11-10', activeKcal: 420, totalKcal: 2300, steps: 8000 },
      { day: '2026-11-11', activeKcal: null, totalKcal: null, steps: 5000 },
    ])
  })

  it('descarta valores negativos o por encima de los límites', () => {
    const result = activityFromTotals(
      [
        { day: '2026-11-10', value: -5 },
        { day: '2026-11-11', value: 10_001 },
      ],
      [{ day: '2026-11-10', value: 20_001 }],
      [{ day: '2026-11-10', value: 200_001 }],
      TODAY,
    )
    expect(result).toEqual([])
  })
})
