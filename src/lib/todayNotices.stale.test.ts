import { describe, expect, it, vi } from 'vitest'
import { NO_MISSING } from '@/lib/missingShopping'
import { todayNotices } from './todayNotices'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const notices = (stale: Array<{ name: string; days: number }>) =>
  todayNotices({ thaw: [], missing: NO_MISSING, offer: null, warnings: [], mealCount: 0, stale, selfId: 'u1', today: '2027-01-10', scope: 'house' })

describe('aviso de «Hoy» de lo que lleva sin renovarse', () => {
  it('con uno lo nombra y lleva a «Pendientes», sin hablar de caducidad', () => {
    const [notice] = notices([{ name: 'Lechuga', days: 6 }])
    expect(notice).toMatchObject({ kind: 'stale', title: 'Revisa: Lechuga', detail: 'Lleva 6 días sin renovarse, revísalo' })
    expect(notice.target).toMatchObject({ type: 'path', to: expect.stringContaining('#pending-review') })
  })

  it('con varios dice cuántos', () => {
    const [notice] = notices([{ name: 'Lechuga', days: 6 }, { name: 'Tomate', days: 9 }])
    expect(notice.title).toBe('2 alimentos por revisar')
    expect(notice.detail).toBe('Lechuga lleva 6 días sin renovarse, y 1 más')
  })

  it('sin nada pasado no hay aviso', () => {
    expect(notices([])).toEqual([])
  })
})
