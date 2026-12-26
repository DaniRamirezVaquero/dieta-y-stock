import { beforeEach, describe, expect, it } from 'vitest'
import { clearReviewDraft, loadReviewDraft, saveReviewDraft, type ReviewWizardDraft } from './reviewDraft'

const DRAFT = { step: 'girths', tanita: { weight: '80' }, girths: {}, photos: [] } as unknown as ReviewWizardDraft

describe('borrador de las medidas', () => {
  beforeEach(() => localStorage.clear())

  it('vale el mismo día y por persona', () => {
    saveReviewDraft('u1', '2026-12-26', DRAFT)
    expect(loadReviewDraft('u1', '2026-12-26')).toMatchObject({ step: 'girths', tanita: { weight: '80' } })
    expect(loadReviewDraft('u1', '2026-12-27')).toBeNull()
    expect(loadReviewDraft('u2', '2026-12-26')).toBeNull()
    clearReviewDraft('u1')
    expect(loadReviewDraft('u1', '2026-12-26')).toBeNull()
  })

  it('lo ilegible se ignora', () => {
    localStorage.setItem('taper:review-draft:u1', '{')
    expect(loadReviewDraft('u1', '2026-12-26')).toBeNull()
  })
})
