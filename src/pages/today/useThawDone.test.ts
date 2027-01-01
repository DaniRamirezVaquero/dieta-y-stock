import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { canMoveDirectly, moveThawReminder } from '@/lib/thawMove'
import type { ThawReminder } from '@/lib/thawReminders'
import { cancelNotice } from '@/platform/nativeNotices'
import { THAW_DONE_CHOOSE, THAW_DONE_FAILED, useThawDone } from './useThawDone'

vi.mock('@/lib/thawMove', () => ({ canMoveDirectly: vi.fn(), moveThawReminder: vi.fn() }))
vi.mock('@/platform/nativeNotices', () => ({ cancelNotice: vi.fn() }))

const reminder = (name: string, date = '2026-12-25') => ({ name, date }) as ThawReminder
const run = (props: { date: string | null; reminders: ThawReminder[] }) => {
  const onDone = vi.fn()
  const view = renderHook(() => useThawDone({ householdId: 'h', today: '2026-12-24', onDone, ...props }))
  return { onDone, view }
}

beforeEach(() => {
  vi.mocked(canMoveDirectly).mockReturnValue(true)
  vi.mocked(moveThawReminder).mockReset().mockResolvedValue({ ok: true, ids: [] })
  vi.mocked(cancelNotice).mockReset().mockResolvedValue()
})

describe('«Ya lo saqué»', () => {
  it('mueve lo de ese día una sola vez y retira el aviso', async () => {
    const { onDone, view } = run({ date: '2026-12-25', reminders: [reminder('Pollo'), reminder('Pan', '2026-12-24')] })
    view.rerender()
    await waitFor(() => expect(onDone).toHaveBeenCalledWith('En la nevera: Pollo.'))
    expect(moveThawReminder).toHaveBeenCalledTimes(1)
    expect(cancelNotice).toHaveBeenCalledWith('thaw-2026-12-25')
  })

  it('lo que hay que elegir se queda y el aviso también', async () => {
    vi.mocked(canMoveDirectly).mockReturnValue(false)
    const { onDone } = run({ date: '2026-12-25', reminders: [reminder('Pollo')] })
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(THAW_DONE_CHOOSE))
    expect(cancelNotice).not.toHaveBeenCalled()
  })

  it('dice si falla', async () => {
    vi.mocked(moveThawReminder).mockResolvedValue({ ok: false, ids: [] })
    const { onDone } = run({ date: '2026-12-25', reminders: [reminder('Pollo')] })
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(THAW_DONE_FAILED))
  })

  it('un toque de un día pasado o sin venir del aviso no mueve nada', () => {
    run({ date: '2026-12-23', reminders: [reminder('Pollo', '2026-12-23')] })
    run({ date: null, reminders: [reminder('Pollo')] })
    expect(moveThawReminder).not.toHaveBeenCalled()
  })
})
