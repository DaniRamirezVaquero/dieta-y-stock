import { describe, expect, it } from 'vitest'
import type { Measurement } from '@/lib/profiles'
import type { ProgressPhoto } from '@/lib/progressPhotos'
import { reviewCardView } from '@/lib/reviewCard'
import type { ReviewWizardDraft } from '@/lib/reviewDraft'

const TODAY = '2026-12-26'

const measure = (measuredOn: string, over: Partial<Measurement> = {}) =>
  ({ id: measuredOn, measuredOn, source: 'tanita', weightKg: 80, waistCm: null, hipCm: null, chestCm: null, bicepsRightCm: null, bicepsLeftCm: null, quadRightCm: null, quadLeftCm: null, gluteCm: null, ...over }) as Measurement
const photo = (takenOn: string) => ({ id: `${takenOn}-p`, takenOn }) as ProgressPhoto

const view = (over: Partial<Parameters<typeof reviewCardView>[0]> = {}) =>
  reviewCardView({ today: TODAY, nextReviewOn: TODAY, own: true, measurements: [], photos: [], reviewedOn: [], draft: null, proposal: false, ...over })

describe('reviewCardView', () => {
  it('antes de que toque: fecha, cuánto falta y la última vez de cada parte', () => {
    const result = view({ nextReviewOn: '2026-12-29', today: TODAY, measurements: [measure('2026-12-01')], reviewedOn: ['2026-12-01'] })
    expect(result).toMatchObject({ sub: 'Próxima: martes 29 dic · en 3 días', tag: null, ring: false, quiet: false })
    expect(result.measures).toEqual({ detail: 'Última vez: 1 dic', state: 'idle', action: null })
    expect(result.balance).toEqual({ detail: 'Última vez: 1 dic', state: 'idle', action: null })
  })

  it('el día que toca resalta las medidas', () => {
    const result = view()
    expect(result).toMatchObject({ sub: 'Sábado 26 dic', tag: 'today', ring: true, quiet: true })
    expect(result.measures).toMatchObject({ state: 'now', action: 'Apuntar medidas' })
    expect(result.balance).toEqual({ detail: 'Últimas 4 semanas · 2 minutos', state: 'idle', action: null })
  })

  it('pasada la fecha queda pendiente', () => {
    expect(view({ nextReviewOn: '2026-12-22' })).toMatchObject({ sub: 'Pendiente desde el martes 22 dic', tag: 'overdue', ring: true })
  })

  it('un peso suelto no cuenta como medidas hechas', () => {
    const result = view({ measurements: [measure(TODAY, { source: 'manual' })] })
    expect(result.measures.state).toBe('now')
  })

  it('con un borrador a medias cuenta lo apuntado y ofrece seguir', () => {
    const draft = { tanita: { weight: '80', bodyFat: '20', muscle: '60', water: '', visceral: '', bone: '' }, girths: { waistCm: '' }, photos: [] } as unknown as ReviewWizardDraft
    const result = view({ draft })
    expect(result.measures).toEqual({ detail: 'A medias: tienes un borrador de hoy en este móvil, con 3 cifras de la báscula', state: 'now', action: 'Seguir donde lo dejé' })
    expect(result.tag).toBe('today')
  })

  it('con las medidas hechas falta la segunda parte', () => {
    const result = view({ nextReviewOn: '2027-01-09', measurements: [measure(TODAY, { waistCm: 88, hipCm: 101 })], photos: [photo(TODAY), photo(TODAY), photo(TODAY)], proposal: true })
    expect(result).toMatchObject({ sub: 'Sábado 26 dic · la próxima, el 9 ene 2027', tag: 'missing', ring: true })
    expect(result.measures).toEqual({ detail: 'Hechas hoy: Báscula, 2 perímetros y 3 fotos', state: 'done', action: null })
    expect(result.balance).toEqual({ detail: 'Últimas 4 semanas · 2 minutos · propone un ajuste de kcal', state: 'now', action: 'Ver cómo ha ido' })
  })

  it('con las dos partes hechas hoy, «Hecha»', () => {
    const result = view({ nextReviewOn: '2027-01-09', measurements: [measure(TODAY, { source: 'renpho' })], reviewedOn: [TODAY] })
    expect(result).toMatchObject({ tag: 'done', ring: false, quiet: true, sub: 'Próxima: sábado 9 ene · en 14 días' })
    expect(result.measures.detail).toBe('Hechas hoy: RENPHO')
    expect(result.balance).toEqual({ detail: 'Vista hoy', state: 'done', action: null })
  })

  it('de otra persona no hay «Cómo ha ido» ni acciones', () => {
    const result = view({ own: false })
    expect(result.balance).toBeNull()
    expect(result.measures.action).toBeNull()
    expect(result.ring).toBe(false)
  })
})
