import { describe, expect, it, vi } from 'vitest'
import { pendingMigrations } from './pending-migrations.mjs'
import { fetchApplied, waitForMigrations } from './wait-for-migrations.mjs'

const files = ['20261101000000_old.sql', '20270101000000_new.sql', 'README.md']
const run = (applied, now) => {
  const sleep = vi.fn()
  const result = waitForMigrations({ applied, pending: (names) => pendingMigrations(names, files), sleep, now, log: () => {} })
  return { result, sleep }
}

describe('wait-for-migrations', () => {
  it('solo cuentan las posteriores a la base, por nombre', () => {
    expect(pendingMigrations([], files).map((m) => m.name)).toEqual(['new'])
    expect(pendingMigrations(['new'], files)).toEqual([])
  })

  it('espera hasta que aparece, aguantando errores', async () => {
    const applied = vi.fn().mockRejectedValueOnce(new Error('HTTP 404')).mockResolvedValueOnce([]).mockResolvedValue(['new'])
    const { result, sleep } = run(applied, () => 0)
    expect(await result).toBe(true)
    expect(sleep).toHaveBeenCalledTimes(2)
  })

  it('se rinde al pasar el plazo', async () => {
    let time = 0
    const { result } = run(async () => [], () => (time += 15 * 60_000))
    expect(await result).toBe(false)
  })

  it('pregunta a la RPC con la anon key', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ['new'] })
    expect(await fetchApplied('https://x.test', 'k', fetcher)).toEqual(['new'])
    expect(fetcher.mock.calls[0][0]).toBe('https://x.test/rest/v1/rpc/applied_migrations')
    fetcher.mockResolvedValue({ ok: false, status: 404 })
    await expect(fetchApplied('https://x.test', 'k', fetcher)).rejects.toThrow('HTTP 404')
  })
})
