import { describe, expect, it, vi } from 'vitest'
import { NO_MISSING } from '@/lib/missingShopping'
import { todayNotices } from './todayNotices'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const notices = (scraps: string[], mealCount = 0) =>
  todayNotices({ thaw: [], missing: NO_MISSING, offer: null, warnings: [], mealCount, scraps, selfId: 'u1', today: '2026-11-03', scope: 'mine' })

describe('aviso de restos por revisar (issue 420)', () => {
  it('uno solo, con su nombre, como nota y a su apartado de «Pendientes»', () => {
    const [notice] = notices(['Contramuslo de pollo'])
    expect(notice).toMatchObject({ kind: 'scraps', level: 'note', title: '1 resto por revisar', detail: 'Contramuslo de pollo' })
    expect(notice.target).toMatchObject({ type: 'path', to: expect.stringContaining('#pending-scraps') })
  })

  it('varios, y va el último', () => {
    const rows = notices(['Contramuslo de pollo', 'Queso', 'Carne'], 2)
    expect(rows.map((row) => row.kind)).toEqual(['meals', 'scraps'])
    expect(rows[1]).toMatchObject({ title: '3 restos por revisar', detail: 'Contramuslo de pollo y 2 más' })
  })

  it('sin restos no sale', () => {
    expect(notices([])).toEqual([])
  })
})
