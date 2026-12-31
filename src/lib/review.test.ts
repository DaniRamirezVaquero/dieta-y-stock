import { describe, expect, it } from 'vitest'
import { buildReviewDraft, defaultNextReview, emptyGirths, emptyReviewChoice, reviewStatus, type TanitaInput } from '@/lib/review'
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

  it('la visita marcada sin cifras se guarda en la medida del día; si ya la tenía no hay nada que guardar', () => {
    const marked = buildReviewDraft(existing, null, null, '2026-12-28', null, true)
    expect(marked.kind === 'draft' && marked.draft).toMatchObject({ visit: true, weightKg: 77.9 })
    expect(marked.kind === 'draft' && marked.existingId).toBe('m1')
    expect(buildReviewDraft({ ...existing, visit: true }, null, null, '2026-12-28', null, true)).toEqual({ kind: 'nothing' })
  })

  it('desmarcarla la quita y sin casilla (null) se conserva', () => {
    const removed = buildReviewDraft({ ...existing, visit: true }, null, null, '2026-12-28', null, false)
    expect(removed.kind === 'draft' && removed.draft.visit).toBe(false)
    const kept = buildReviewDraft({ ...existing, visit: true }, tanita, null, '2026-12-28')
    expect(kept.kind === 'draft' && kept.draft.visit).toBe(true)
  })

  it('la visita sin medida ese día pide el peso', () => {
    expect(buildReviewDraft(null, null, null, '2026-12-28', null, true)).toEqual({ kind: 'needsWeight' })
    const result = buildReviewDraft(null, null, null, '2026-12-28', 77.8, true)
    expect(result.kind === 'draft' && result.draft).toMatchObject({ visit: true, weightKg: 77.8 })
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

describe('terminar la revisión sin apuntar nada', () => {
  const today = '2026-12-31'
  const move = 'Pasar al jueves 14 ene'

  it('hoy o pasada: sigue pendiente y se puede pasar', () => {
    for (const nextReviewOn of [today, '2026-12-20']) {
      expect(emptyReviewChoice({ nextReviewOn }, today)).toEqual({
        text: 'La revisión sigue pendiente. Puedes hacerla otro día o pasar a la siguiente.',
        keepLabel: 'Dejarla pendiente',
        moveLabel: move,
      })
    }
  })

  it('futura antes de hoy + 14: se puede mantener o pasar', () => {
    expect(emptyReviewChoice({ nextReviewOn: '2027-01-03' }, today)).toEqual({
      text: 'Tu próxima revisión sigue siendo el domingo 3 ene.',
      keepLabel: 'Mantener la fecha',
      moveLabel: move,
    })
  })

  it('en hoy + 14 o después solo se mantiene', () => {
    for (const nextReviewOn of ['2027-01-14', '2027-02-01']) {
      expect(emptyReviewChoice({ nextReviewOn }, today)).toMatchObject({ keepLabel: 'Mantener la fecha', moveLabel: null })
    }
  })

  it('sin fecha, con perfil', () => {
    expect(emptyReviewChoice({ nextReviewOn: null }, today)).toEqual({
      text: 'Aún no tienes fecha para la próxima revisión.',
      keepLabel: 'Dejarla sin fecha',
      moveLabel: 'Ponerla el jueves 14 ene',
    })
  })

  it('sin perfil no hay dónde guardarla', () => {
    expect(emptyReviewChoice(null, today)).toEqual({ text: 'Aún no tienes fecha para la próxima revisión.', keepLabel: 'Volver a Progreso', moveLabel: null })
  })
})
