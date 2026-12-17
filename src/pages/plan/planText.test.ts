import { describe, expect, it } from 'vitest'
import { batchExitNotice, locationLabel, servingsLabel, timesLabel, weekdaysLabel } from './planText'

describe('planText', () => {
  it('concuerda singular y plural', () => {
    expect(servingsLabel(1)).toBe('1 ración')
    expect(servingsLabel(4)).toBe('4 raciones')
    expect(timesLabel(1)).toBe('1 vez')
    expect(timesLabel(3)).toBe('3 veces')
  })
  it('describe dónde estarán las raciones y omite los ceros', () => {
    expect(locationLabel({ fresh: 1, fridge: 2, freezer: 0 })).toBe('1 recién hecha · 2 a la nevera')
    expect(locationLabel({ fresh: 2, fridge: 0, freezer: 1 })).toBe('2 recién hechas · 1 al congelador')
    expect(locationLabel({ fresh: 0, fridge: 0, freezer: 0 })).toBe('')
  })
  it('avisa de que una comida ha salido de su tanda', () => {
    expect(batchExitNotice({ date: '2026-11-04', meal: 'dinner' }, 'Pollo al curry', false)).toBe(
      'La cena del mié 4 ha salido de la tanda de Pollo al curry.',
    )
    expect(batchExitNotice({ date: '2026-11-03', meal: 'breakfast' }, 'Avena', true)).toBe(
      'El desayuno del mar 3 ha salido de la tanda de Avena, que se ha deshecho al quedarse con una sola comida.',
    )
  })
  it('lista los días distintos en orden', () => {
    expect(weekdaysLabel(['2026-11-07', '2026-11-02', '2026-11-02', '2026-11-04'])).toBe('lun, mié, sáb')
  })
})
