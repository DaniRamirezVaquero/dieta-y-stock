import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '@/auth/authContext'
import { AutoImportContext, type AutoImportValue } from '@/import/autoImportContext'
import type { ChunkRow } from '@/lib/dietImportJob'

const mocks = vi.hoisted(() => ({
  startJob: vi.fn(),
  addChunks: vi.fn(),
  fetchChunks: vi.fn(),
  runChunk: vi.fn(),
  deleteJob: vi.fn(),
  maxJobMs: 60_000,
}))
vi.mock('@/lib/dietImportJob', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dietImportJob')>()),
  startImportJob: mocks.startJob,
  addChunks: mocks.addChunks,
  fetchChunks: mocks.fetchChunks,
  runChunk: mocks.runChunk,
  deleteImportJob: mocks.deleteJob,
}))
vi.mock('@/import/AutoImportProvider', () => ({
  POLL_MS: 5,
  get MAX_JOB_MS() {
    return mocks.maxJobMs
  },
}))

import { useFoodDataJob } from './useFoodDataJob'

const GOOD = '{"alimentos_nuevos":[{"nombre":"Kéfir","kcal":61,"proteina":3.3,"hidratos":4,"grasa":3.5}]}'
let rows: ChunkRow[] = []

function installServer(answer: string) {
  rows = []
  mocks.startJob.mockResolvedValue({ data: 'job-1', error: null })
  mocks.addChunks.mockImplementation(async (_h: string, _j: string, specs: Array<{ position: number }>) => {
    rows = specs.map((spec, index): ChunkRow => ({
      id: `c${index}`, kind: 'foods', week: null, position: spec.position, status: 'queued', attempts: 0, answer: null,
      error: null, retryAfter: null, updatedAt: new Date().toISOString(),
    }))
    return { data: rows, error: null }
  })
  mocks.fetchChunks.mockImplementation(async () => ({ data: rows.map((row) => ({ ...row })), error: null }))
  mocks.runChunk.mockImplementation(async (chunkId: string) => {
    const row = rows.find((item) => item.id === chunkId)
    if (row) setTimeout(() => Object.assign(row, { status: 'done', answer }), 0)
    return { kind: 'started' }
  })
}

const auth = { status: 'signedIn', membership: { householdId: 'h1' } } as unknown as AuthContextValue
const importing = { state: { phase: 'working', done: 1, total: 3, waiting: false } } as unknown as AutoImportValue

function Probe() {
  const job = useFoodDataJob()
  const [kcal, setKcal] = useState<number | null>(null)
  return (
    <div>
      <p data-testid="phase">{job.state.phase}</p>
      {job.state.phase === 'failed' && <p>{job.state.message}</p>}
      {kcal !== null && <p data-testid="kcal">{kcal}</p>}
      <p data-testid="blocked">{String(job.blocked)}</p>
      <button onClick={() => job.start([{ name: 'Kéfir', units: [] }], { onDone: (data) => setKcal(data.get('kefir')?.macros?.kcal ?? -1) })}>Pedir</button>
      <button onClick={job.cancel}>Cancelar</button>
    </div>
  )
}
const setup = (imp: AutoImportValue | null = null) =>
  render(
    <AuthContext.Provider value={auth}>
      <AutoImportContext.Provider value={imp}>
        <Probe />
      </AutoImportContext.Provider>
    </AuthContext.Provider>,
  )

describe('useFoodDataJob', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.maxJobMs = 60_000
  })

  it('crea el trabajo, espera la respuesta, entrega los datos y borra el trabajo', async () => {
    installServer(GOOD)
    setup()
    await userEvent.click(screen.getByText('Pedir'))
    await waitFor(() => expect(screen.getByTestId('kcal').textContent).toBe('61'))
    expect(screen.getByTestId('phase').textContent).toBe('idle')
    expect(mocks.runChunk).toHaveBeenCalledTimes(1)
    expect(mocks.deleteJob).toHaveBeenCalledWith('job-1')
  })

  it('una respuesta inválida se corrige una vez y, si sigue mal, falla y borra el trabajo', async () => {
    installServer('no es json')
    setup()
    await userEvent.click(screen.getByText('Pedir'))
    await waitFor(() => expect(screen.getByTestId('phase').textContent).toBe('failed'))
    expect(mocks.runChunk).toHaveBeenCalledTimes(2)
    expect(mocks.deleteJob).toHaveBeenCalledWith('job-1')
  })

  it('un error de la función falla con su mensaje', async () => {
    installServer(GOOD)
    mocks.runChunk.mockResolvedValue({ kind: 'error', message: 'Hoy ya se ha usado todo el cupo.' })
    setup()
    await userEvent.click(screen.getByText('Pedir'))
    expect(await screen.findByText('Hoy ya se ha usado todo el cupo.')).toBeTruthy()
  })

  it('cancelar y desmontar borran el trabajo', async () => {
    installServer(GOOD)
    mocks.runChunk.mockResolvedValue({ kind: 'started' })
    const { unmount } = setup()
    await userEvent.click(screen.getByText('Pedir'))
    await waitFor(() => expect(mocks.addChunks).toHaveBeenCalled())
    await userEvent.click(screen.getByText('Cancelar'))
    expect(screen.getByTestId('phase').textContent).toBe('idle')
    expect(mocks.deleteJob).toHaveBeenCalledWith('job-1')
    mocks.deleteJob.mockClear()
    await userEvent.click(screen.getByText('Pedir'))
    await waitFor(() => expect(mocks.addChunks).toHaveBeenCalledTimes(2))
    unmount()
    expect(mocks.deleteJob).toHaveBeenCalledWith('job-1')
  })

  it('no arranca mientras hay una importación en marcha', async () => {
    installServer(GOOD)
    setup(importing)
    expect(screen.getByTestId('blocked').textContent).toBe('true')
    await act(async () => userEvent.click(screen.getByText('Pedir')))
    expect(mocks.startJob).not.toHaveBeenCalled()
  })

  it('falla al pasar el tope de tiempo y borra el trabajo', async () => {
    installServer(GOOD)
    mocks.runChunk.mockResolvedValue({ kind: 'started' })
    mocks.maxJobMs = 30
    setup()
    await userEvent.click(screen.getByText('Pedir'))
    await waitFor(() => expect(screen.getByTestId('phase').textContent).toBe('failed'))
    expect(mocks.deleteJob).toHaveBeenCalledWith('job-1')
  })

  it('tres fallos seguidos al consultar el trabajo lo hacen fallar con el mensaje del error', async () => {
    installServer(GOOD)
    mocks.runChunk.mockResolvedValue({ kind: 'started' })
    mocks.fetchChunks.mockResolvedValue({ data: null, error: { message: 'Sin conexión.' } })
    setup()
    await userEvent.click(screen.getByText('Pedir'))
    expect(await screen.findByText('Sin conexión.')).toBeTruthy()
    expect(mocks.fetchChunks).toHaveBeenCalledTimes(3)
  })

  it('un fallo de consulta aislado no lo tumba', async () => {
    installServer(GOOD)
    mocks.fetchChunks.mockResolvedValueOnce({ data: null, error: { message: 'Sin conexión.' } })
    mocks.fetchChunks.mockImplementation(async () => ({ data: rows.map((row) => ({ ...row })), error: null }))
    setup()
    await userEvent.click(screen.getByText('Pedir'))
    await waitFor(() => expect(screen.getByTestId('kcal').textContent).toBe('61'))
  })

  it('desmontar con la creación del trabajo pendiente borra el trabajo cuando llega', async () => {
    installServer(GOOD)
    let resolveStart: (value: { data: string; error: null }) => void = () => {}
    mocks.startJob.mockReturnValue(new Promise((resolve) => (resolveStart = resolve)))
    const { unmount } = setup()
    await userEvent.click(screen.getByText('Pedir'))
    unmount()
    expect(mocks.deleteJob).not.toHaveBeenCalled()
    await act(async () => resolveStart({ data: 'job-9', error: null }))
    expect(mocks.deleteJob).toHaveBeenCalledWith('job-9')
    expect(mocks.addChunks).not.toHaveBeenCalled()
  })

  it('si runChunk lanza una excepción, falla en vez de esperar al tope de tiempo', async () => {
    installServer(GOOD)
    mocks.runChunk.mockRejectedValue(new Error('red caída'))
    setup()
    await userEvent.click(screen.getByText('Pedir'))
    await waitFor(() => expect(screen.getByTestId('phase').textContent).toBe('failed'))
    expect(mocks.deleteJob).toHaveBeenCalledWith('job-1')
  })
})
