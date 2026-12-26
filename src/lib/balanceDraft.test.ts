import { beforeEach, describe, expect, it } from 'vitest'
import { clearBalanceDraft, loadBalanceDraft, saveBalanceDraft } from './balanceDraft'

const answers = { hunger: 2, energy: null, digestion: 3, note: 'bien' } as const

describe('balanceDraft', () => {
  beforeEach(() => localStorage.clear())

  it('guarda el paso y las respuestas por separado', () => {
    saveBalanceDraft('u1', '2026-12-26', { step: 3 })
    saveBalanceDraft('u1', '2026-12-26', { answers })

    expect(loadBalanceDraft('u1', '2026-12-26')).toEqual({ step: 3, answers })
  })

  it('no vale otro día ni para otra persona, y se borra al terminar', () => {
    saveBalanceDraft('u1', '2026-12-26', { step: 2, answers })

    expect(loadBalanceDraft('u1', '2026-12-27')).toEqual({ step: 0, answers: null })
    expect(loadBalanceDraft('u2', '2026-12-26')).toEqual({ step: 0, answers: null })
    clearBalanceDraft('u1')
    expect(loadBalanceDraft('u1', '2026-12-26')).toEqual({ step: 0, answers: null })
  })

  it('descarta lo que no se entiende', () => {
    localStorage.setItem('taper:balance-draft:u1', '{')
    expect(loadBalanceDraft('u1', '2026-12-26')).toEqual({ step: 0, answers: null })
  })
})
