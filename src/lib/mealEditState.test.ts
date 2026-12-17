import { describe, expect, it } from 'vitest'
import { buildMealDetail } from './mealDetail'
import { editStart, eyeRowKey, lineKey, mainKey } from './mealEditState'
import type { MealLog } from './mealLogs'

const log = (detail?: MealLog['detail']): MealLog => ({ userId: 'u1', status: 'adjusted', awaySize: null, macros: null, detail })

describe('editStart', () => {
  it('sin detail no hay nada guardado', () => {
    expect(editStart(undefined)).toEqual({ mains: {}, lines: {}, removed: [], added: [], other: {}, finished: [], byEye: {} })
    expect(editStart(log())).toEqual({ mains: {}, lines: {}, removed: [], added: [], other: {}, finished: [], byEye: {} })
  })

  it('pasa lo guardado a la forma del formulario y reconoce lo quitado', () => {
    const detail = buildMealDetail({
      mains: new Map([['i1', 100], ['i2', 0]]),
      lines: new Map([['fixed:u1:f1', 0], ['fixed:u1:f2', 12.5]]),
      other: [{ key: 'o1', kind: 'food', foodId: 'f9', grams: 30 }],
      added: [{ key: 'a1', userId: 'u1', foodId: 'f3', grams: 80, replaces: 'main:u1:i2' }],
    })
    const start = editStart(log(detail))
    expect(start.mains).toEqual({ 'u1:i1': 100, 'u1:i2': 0 })
    expect(start.lines).toEqual({ 'fixed:u1:f1': 0, 'fixed:u1:f2': 12.5 })
    expect(start.removed).toEqual([mainKey('u1', 'i2'), lineKey('fixed:u1:f1')])
    expect(start.added).toHaveLength(1)
    expect(start.other).toEqual({ u1: detail.other })
  })

  it('una cantidad «a ojo» a 0 vuelve como fila quitada', () => {
    const detail = buildMealDetail({
      mains: new Map(),
      lines: new Map(),
      other: [],
      byEye: [{ foodId: 'f1', userId: 'u1', grams: 0 }, { foodId: 'f2', userId: 'u1', grams: 60 }],
    })
    expect(editStart(log(detail)).removed).toEqual([eyeRowKey('f1', 'u1')])
  })
})

describe('editStart con el batido (fase 46)', () => {
  const key = 'shake:f-whey:u1'

  it('«Lo he tomado» lo deja contado con sus gramos, aunque estuviera quitado', () => {
    const log = {
      userId: 'u1',
      status: 'adjusted' as const,
      awaySize: null,
      macros: null,
      detail: buildMealDetail({ mains: new Map(), lines: new Map([[key, 0]]), other: [] }),
    }
    const start = editStart(log, { key, grams: 30, taken: true })
    expect(start.lines[key]).toBe(30)
    expect(start.removed).not.toContain(lineKey(key))
  })

  it('una comida apuntada sola empieza sin él: solo cuenta si se marca', () => {
    const log = { userId: 'u1', status: 'eaten' as const, awaySize: null, macros: null, autoConfirmed: true as const }
    const start = editStart(log, { key, grams: 30, taken: false })
    expect(start.lines[key]).toBe(0)
    expect(start.removed).toContain(lineKey(key))
  })
})
