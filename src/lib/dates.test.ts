import { describe, expect, it } from 'vitest'
import {
  addDays,
  daysBetween,
  defaultDietStart,
  formatDay,
  formatDayRecent,
  formatDayInline,
  formatDayLong,
  formatDateRange,
  formatWeekRange,
  isoWeekday,
  isValidISODate,
  mondayOf,
  todayInMadrid,
  dayClock,
  todayISO,
} from './dates'

describe('formatDay', () => {
  it('formatea sin desplazar el día', () => {
    expect(formatDay('2026-10-24')).toBe('24 oct 2026')
    expect(formatDay('2026-01-01')).toBe('1 ene 2026')
  })
})

describe('todayISO', () => {
  it('usa la fecha local con ceros a la izquierda', () => {
    expect(todayISO(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })
})

describe('todayInMadrid', () => {
  it('da el día de Madrid aunque en UTC todavía sea el anterior', () => {
    expect(todayInMadrid(new Date('2026-11-20T23:30:00Z'))).toBe('2026-11-21')
    expect(todayInMadrid(new Date('2026-07-20T22:30:00Z'))).toBe('2026-07-21')
  })
  it('y el mismo día si en Madrid aún no ha cambiado', () => {
    expect(todayInMadrid(new Date('2026-11-20T22:30:00Z'))).toBe('2026-11-20')
  })
})

describe('utilidades de fechas', () => {
  it('valida fechas ISO', () => {
    expect(isValidISODate('2026-11-01')).toBe(true)
    expect(isValidISODate('2026-02-30')).toBe(false)
    expect(isValidISODate('1/1/2026')).toBe(false)
    expect(isValidISODate('')).toBe(false)
  })
  it('suma días cruzando mes y año', () => {
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
  it('cuenta días entre fechas', () => {
    expect(daysBetween('2026-11-01', '2026-11-15')).toBe(14)
    expect(daysBetween('2026-11-15', '2026-11-01')).toBe(-14)
  })
  it('da el día de la semana ISO y el lunes', () => {
    expect(isoWeekday('2026-11-01')).toBe(7)
    expect(isoWeekday('2026-11-02')).toBe(1)
    expect(mondayOf('2026-11-01')).toBe('2026-10-26')
    expect(mondayOf('2026-11-02')).toBe('2026-11-02')
  })
  it('propone el lunes de inicio de la dieta', () => {
    expect(defaultDietStart('2026-11-01')).toBe('2026-11-02')
    expect(defaultDietStart('2026-11-02')).toBe('2026-11-02')
    expect(defaultDietStart('2026-11-04')).toBe('2026-11-09')
  })
})

describe('formatDayRecent', () => {
  it('quita el año si es el actual y lo pone si no', () => {
    expect(formatDayRecent('2026-11-03', '2026-11-12')).toBe('3 nov')
    expect(formatDayRecent('2025-11-03', '2026-11-12')).toBe('3 nov 2025')
  })
})

describe('formatDayLong', () => {
  it('pone el día de la semana y el mes corto', () => {
    expect(formatDayLong('2026-11-03')).toBe('Martes 3 nov')
    expect(formatDayLong('2026-11-08')).toBe('Domingo 8 nov')
  })
})

describe('formatDayInline', () => {
  it('va en minúscula para frases corridas', () => {
    expect(formatDayInline('2026-11-02')).toBe('lunes 2 nov')
    expect(formatDayInline('2026-11-08')).toBe('domingo 8 nov')
  })
})

describe('formatWeekRange', () => {
  it('une los días de un mismo mes', () => {
    expect(formatWeekRange('2026-11-02')).toBe('2–8 nov')
  })
  it('nombra los dos meses si la semana los cruza', () => {
    expect(formatWeekRange('2026-10-27')).toBe('27 oct – 2 nov')
  })
  it('añade los años si la semana cruza de año', () => {
    expect(formatWeekRange('2026-12-28')).toBe('28 dic 2026 – 3 ene 2027')
  })
})

describe('formatDateRange', () => {
  it('cubre varias semanas con las mismas reglas que una semana', () => {
    expect(formatDateRange('2026-11-04', '2026-11-15')).toBe('4–15 nov')
    expect(formatDateRange('2026-10-28', '2026-11-08')).toBe('28 oct – 8 nov')
    expect(formatDateRange('2026-12-30', '2027-01-10')).toBe('30 dic 2026 – 10 ene 2027')
  })
})

describe('dayClock', () => {
  const at = (time: string) => new Date(`2026-11-21T${time}:00`)

  it('antes del corte sigue siendo el final del día anterior', () => {
    const clock = dayClock(at('01:00'), '04:00')
    expect(todayISO(clock)).toBe('2026-11-20')
    expect([clock.getHours(), clock.getMinutes()]).toEqual([23, 59])
    expect(todayISO(dayClock(at('03:59')))).toBe('2026-11-20')
  })

  it('desde el corte es el día nuevo, con su hora', () => {
    expect(dayClock(at('04:00'), '04:00')).toEqual(at('04:00'))
    expect(dayClock(at('01:00'), '00:00')).toEqual(at('01:00'))
  })

  it('la noche del cambio de hora no pierde ni repite el día', () => {
    expect(todayISO(dayClock(new Date('2026-10-25T02:30:00'), '04:00'))).toBe('2026-10-24')
    expect(todayISO(dayClock(new Date('2027-03-28T03:00:00'), '04:00'))).toBe('2027-03-27')
  })
})
