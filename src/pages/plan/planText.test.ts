import { describe, expect, it } from 'vitest'
import {
  awaySummary,
  batchExitNotice,
  wholeWeekNotice,
  locationLabel,
  servingsLabel,
  timesLabel,
  weekdaysLabel,
  removedAwayText,
  shortSpanText,
  spanText,
} from './planText'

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
  it('resume quién está fuera en el chip de una comida', () => {
    expect(awaySummary(['Dani'], [])).toBe('En casa')
    expect(awaySummary(['Dani', 'Ana'], [])).toBe('Los dos en casa')
    expect(awaySummary(['Dani', 'Ana', 'Leo'], [])).toBe('Todos en casa')
    expect(awaySummary(['Dani', 'Ana'], ['Ana'])).toBe('Ana fuera')
    expect(awaySummary(['Dani', 'Ana', 'Leo'], ['Dani', 'Ana'])).toBe('Dani y Ana fuera')
    expect(awaySummary(['Dani', 'Ana'], ['Dani', 'Ana'])).toBe('Los dos fuera')
    expect(awaySummary(['Dani', 'Ana', 'Leo'], ['Dani', 'Ana', 'Leo'])).toBe('Todos fuera')
  })
})

describe('textos de quitar ausencias', () => {
  it('dice el tramo, también de un mes a otro', () => {
    expect(spanText('2026-12-26', '2026-12-26')).toBe('el sábado 26')
    expect(spanText('2026-12-25', '2026-12-27')).toBe('del viernes 25 al domingo 27')
    expect(spanText('2026-11-30', '2026-12-02')).toBe('del lunes 30 nov al miércoles 2 dic')
    expect(shortSpanText('2026-12-25', '2026-12-27')).toBe('Del vie 25 al dom 27 dic')
    expect(shortSpanText('2027-01-09', '2027-01-09')).toBe('Sáb 9 ene')
  })
  it('avisa de lo quitado y de lo que sigue por regla', () => {
    expect(removedAwayText('Ana', ['2026-12-25'], [{ date: '2026-12-25', meal: 'lunch' }])).toBe(
      'Ana come en casa el viernes 25, menos el almuerzo: es de cada viernes.',
    )
    expect(
      removedAwayText('Ana', ['2026-12-25', '2026-12-26'], [
        { date: '2026-12-25', meal: 'lunch' },
        { date: '2026-12-26', meal: 'dinner' },
      ]),
    ).toBe('Quitados los 2 días. Lo de «Fuera cada semana» sigue.')
  })
})

describe('avisos de «Para toda la semana» cuando no se puede en todos los días', () => {
  it('dice cuántas sí y qué días no', () => {
    expect(wholeWeekNotice('dinner', 'Crema', 2, false, ['2026-11-04', '2026-11-06'])).toBe(
      '«Crema» en 2 de las 4 cenas de la semana. Las del mié 4 y vie 6 no la tienen como opción.',
    )
  })

  it('en singular y con la semana empezada', () => {
    expect(wholeWeekNotice('breakfast', 'Yogur', 3, true, ['2026-11-05'])).toBe(
      '«Yogur» en 3 de los 4 desayunos de hoy en adelante. El del jue 5 no la tiene como opción.',
    )
  })

  it('sin días que falten no añade nada', () => {
    expect(wholeWeekNotice('snack', 'Fruta', 7, false, [])).toBe('«Fruta» en las 7 meriendas de la semana.')
  })
})
