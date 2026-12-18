import { describe, expect, it } from 'vitest'
import { buildReviewDraft, defaultNextReview, emptyGirths, reviewStatus, type TanitaInput } from '@/lib/review'
import type { Measurement } from '@/lib/profiles'

const existing: Measurement = {
  id: 'm1',
  userId: 'u1',
  measuredOn: '2026-12-28',
  source: 'health_connect',
  weightKg: 77.9,
  bodyFatPct: 17.6,
  muscleMassKg: null,
  boneMassKg: null,
  waterPct: null,
  visceralFat: null,
  deviceBmrKcal: null,
  waistCm: 84,
  hipCm: null,
  chestCm: null,
  bicepsRightCm: null,
  bicepsLeftCm: null,
  quadRightCm: null,
  quadLeftCm: null,
  gluteCm: null,
  notes: 'ayunas',
}
const tanita: TanitaInput = { weightKg: 77.6, bodyFatPct: 17, muscleMassKg: 61.3, waterPct: null, visceralFat: 8, boneMassKg: null }

describe('próxima revisión', () => {
  it('se propone a 14 días', () => {
    expect(defaultNextReview('2026-12-14')).toBe('2026-12-28')
    expect(defaultNextReview('2026-12-25')).toBe('2027-01-08')
  })

  it('dice cuánto falta, cuándo toca y cuándo se pasó', () => {
    expect(reviewStatus(null, '2026-12-17').kind).toBe('none')
    expect(reviewStatus('2026-12-28', '2026-12-17')).toMatchObject({ kind: 'later', days: 11, title: 'Próxima revisión: lunes 28 dic' })
    expect(reviewStatus('2026-12-18', '2026-12-17').detail).toMatch(/^Mañana/)
    expect(reviewStatus('2026-12-17', '2026-12-17')).toMatchObject({ kind: 'today', title: 'Hoy toca revisión' })
    expect(reviewStatus('2026-12-15', '2026-12-17')).toMatchObject({ kind: 'overdue', days: -2 })
    expect(reviewStatus('2026-12-16', '2026-12-17').detail).toMatch(/^Hace 1 día /)
  })
})

describe('medidas de la revisión', () => {
  it('sin nada apuntado no hay medida', () => {
    expect(buildReviewDraft(existing, null, null, '2026-12-28')).toEqual({ kind: 'nothing' })
    expect(buildReviewDraft(null, null, emptyGirths(), '2026-12-28')).toEqual({ kind: 'nothing' })
  })

  it('perímetros sin ningún peso ese día piden el peso y no lo inventan', () => {
    expect(buildReviewDraft(null, null, { ...emptyGirths(), chestCm: 104 }, '2026-12-28')).toEqual({ kind: 'needsWeight' })
  })

  it('el peso apuntado aparte sirve cuando no hay otro y no convierte la medida en de Tanita', () => {
    const result = buildReviewDraft(null, null, { ...emptyGirths(), chestCm: 104 }, '2026-12-28', 77.8)
    expect(result.kind === 'draft' && result.draft).toMatchObject({ weightKg: 77.8, chestCm: 104, source: 'manual' })
  })

  it('perímetros con una medida del día: se añaden sin perder lo que había', () => {
    const result = buildReviewDraft(existing, null, { ...emptyGirths(), chestCm: 104, bicepsRightCm: 37.2 }, '2026-12-28')
    expect(result.kind).toBe('draft')
    if (result.kind !== 'draft') return
    expect(result.existingId).toBe('m1')
    expect(result.draft).toMatchObject({ weightKg: 77.9, bodyFatPct: 17.6, waistCm: 84, chestCm: 104, bicepsRightCm: 37.2, notes: 'ayunas' })
    // La de Health Connect pasa a manual al añadirle datos a mano.
    expect(result.draft.source).toBe('manual')
  })

  it('la Tanita manda sobre lo que hubiera y marca el origen', () => {
    const result = buildReviewDraft(existing, tanita, null, '2026-12-28')
    expect(result.kind === 'draft' && result.draft).toMatchObject({ source: 'tanita', weightKg: 77.6, bodyFatPct: 17, muscleMassKg: 61.3, waistCm: 84 })
  })

  it('sin medida previa, la Tanita crea una nueva', () => {
    const result = buildReviewDraft(null, tanita, { ...emptyGirths(), waistCm: 83.6 }, '2026-12-28')
    expect(result).toMatchObject({ kind: 'draft', existingId: null })
    expect(result.kind === 'draft' && result.draft).toMatchObject({ measuredOn: '2026-12-28', waistCm: 83.6, source: 'tanita' })
  })
})
