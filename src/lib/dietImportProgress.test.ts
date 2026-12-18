import { describe, expect, it } from 'vitest'
import { cancelDetail, currentPhase, failureKind, formatElapsed, importPhases, missingText } from './dietImportProgress'

type Row = Parameters<typeof importPhases>[0][number]
const row = (id: string, kind: Row['kind'], status: Row['status'], week: Row['week'] = null): Row => ({ id, kind, week, status })

describe('failureKind', () => {
  it('cupo diario en cualquiera de sus formas', () => {
    for (const reason of ['daily', 'household_daily', 'household_model_daily']) expect(failureKind(reason)).toBe('daily')
  })
  it('lo que es del archivo', () => {
    for (const reason of ['blocked', 'bad_request', 'empty', 'too_long', 'document_too_long', 'invalid', 'extraction']) expect(failureKind(reason)).toBe('file')
  })
  it('sin servicio o sin intentos: solo a mano', () => {
    expect(failureKind('not_configured')).toBe('unavailable')
    expect(failureKind('job_budget')).toBe('unavailable')
  })
  it('el resto (cupo por minuto, Gemini saturado, red…) se puede reintentar', () => {
    for (const reason of ['rate', 'busy', 'timeout', 'internal', 'lo-que-sea']) expect(failureKind(reason)).toBe('transient')
  })
})

describe('importPhases', () => {
  it('sin filas solo hay «Leyendo el documento», en curso', () => {
    expect(importPhases([])).toEqual([{ id: 'outline', label: 'Leyendo el documento', status: 'active' }])
  })

  it('agrupa en lectura, semanas y «Completando…», y marca la primera sin acabar', () => {
    const phases = importPhases([
      row('o', 'outline', 'done'),
      row('w1', 'week', 'done', 1),
      row('w2', 'week', 'running', 2),
      row('d1', 'dishes', 'queued'),
      row('d2', 'dishes', 'queued'),
      row('f', 'foods', 'queued'),
    ])
    expect(phases.map((phase) => [phase.label, phase.status])).toEqual([
      ['Leyendo el documento', 'done'],
      ['Semana 1', 'done'],
      ['Semana 2', 'active'],
      ['Completando platos y alimentos', 'pending'],
    ])
  })

  it('las comidas de todos los días tienen su fase', () => {
    const phases = importPhases([row('o', 'outline', 'done'), row('x', 'fixed', 'queued'), row('w1', 'week', 'queued', 1)])
    expect(phases.map((phase) => phase.label)).toEqual(['Leyendo el documento', 'Comidas de todos los días', 'Semana 1'])
    expect(phases[1].status).toBe('active')
    expect(phases[2].status).toBe('pending')
  })

  it('un trozo esencial fallido deja su fase como «falta» y lo posterior pendiente', () => {
    const phases = importPhases([row('o', 'outline', 'done'), row('w1', 'week', 'done', 1), row('w2', 'week', 'failed', 2), row('d', 'dishes', 'queued')])
    expect(phases.map((phase) => phase.status)).toEqual(['done', 'done', 'failed', 'pending'])
    expect(missingText(phases)).toBe('Falta: Semana 2.')
  })

  it('un trozo opcional fallido o abandonado no frena: cuenta como hecho', () => {
    const rows = [row('o', 'outline', 'done'), row('w1', 'week', 'done', 1), row('f', 'foods', 'failed'), row('c', 'dishes', 'queued')]
    const phases = importPhases(rows, (r) => r.kind === 'foods' || r.id === 'c', new Set(['c']))
    expect(phases.every((phase) => phase.status === 'done')).toBe(true)
    expect(currentPhase(phases)).toBeUndefined()
  })

  it('dos semanas se ordenan por número', () => {
    const phases = importPhases([row('w2', 'week', 'queued', 2), row('w1', 'week', 'queued', 1)])
    expect(phases.map((phase) => phase.label)).toEqual(['Leyendo el documento', 'Semana 1', 'Semana 2'])
  })
})

describe('formatElapsed', () => {
  it('minutos y segundos', () => {
    expect(formatElapsed(0)).toBe('0:00')
    expect(formatElapsed(72_000)).toBe('1:12')
    expect(formatElapsed(-5)).toBe('0:00')
    expect(formatElapsed(3_723_000)).toBe('1:02:03')
  })
})

describe('cancelDetail y missingText', () => {
  it('dice qué semanas ya leídas se pierden y que el cupo no vuelve', () => {
    const phases = importPhases([row('o', 'outline', 'done'), row('w1', 'week', 'done', 1), row('w2', 'week', 'done', 2), row('d', 'dishes', 'running')])
    expect(cancelDetail(phases)).toBe('Se pierde lo que ya ha leído Gemini (semana 1 y semana 2) y el cupo que ya se ha usado.')
  })
  it('sin nada leído, lo avanzado y el cupo', () => {
    expect(cancelDetail(undefined)).toBe('Se pierde lo avanzado y el cupo de Gemini que ya se ha usado.')
  })
  it('sin fases fallidas no hay «Falta»', () => {
    expect(missingText([{ id: 'o', label: 'Leyendo el documento', status: 'done' }])).toBeNull()
  })
})
