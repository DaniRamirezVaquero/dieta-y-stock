import { describe, expect, it } from 'vitest'
import { CHART, makeScale, niceTicks } from '@/lib/chartScale'

describe('escalas de las gráficas', () => {
  it('elige marcas redondas que abarcan los datos', () => {
    expect(niceTicks(77.2, 79.1)).toEqual({ ticks: [77, 78, 79, 80], min: 77, max: 80 })
    expect(niceTicks(35, 38).ticks).toEqual([35, 36, 37, 38])
  })

  it('con todos los valores iguales sigue dando un rango', () => {
    const { ticks } = niceTicks(80, 80)

    expect(ticks.length).toBeGreaterThanOrEqual(2)
    expect(ticks[0]).toBeLessThanOrEqual(80)
  })

  it('x lleva el primer día a la izquierda y el último a la derecha; y invierte el eje', () => {
    const scale = makeScale('2026-12-01', '2026-12-15', [77, 79])

    expect(scale.x('2026-12-01')).toBe(CHART.left)
    expect(scale.x('2026-12-15')).toBe(CHART.width - CHART.right)
    expect(scale.y(scale.min)).toBeGreaterThan(scale.y(scale.max))
  })

  it('un solo día no divide por cero', () => {
    expect(Number.isFinite(makeScale('2026-12-01', '2026-12-01', [78]).x('2026-12-01'))).toBe(true)
  })
})
