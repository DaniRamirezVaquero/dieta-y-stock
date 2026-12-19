import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { answerForFake, FAKE_EXTRA_DISH } from '../../supabase/functions/_shared/fakeAnswers.ts'
import type { ChunkRow } from '@/lib/dietImportJob'
import { CATALOG } from '@/lib/dietTestKit'

const mocks = vi.hoisted(() => ({
  household: 'h1' as string | undefined,
  status: 'signedIn' as 'signedIn' | 'signedOut' | 'loading',
  extract: vi.fn(),
  startJob: vi.fn(),
  addChunks: vi.fn(),
  fetchChunks: vi.fn(),
  runChunk: vi.fn(),
  deleteJob: vi.fn(),
  fetchFoods: vi.fn(),
  fetchDishes: vi.fn(),
}))

vi.mock('@/auth/useAuth', () => ({
  useAuth: () => ({ status: mocks.status, membership: mocks.household ? { householdId: mocks.household } : null }),
}))
vi.mock('@/lib/documentText', () => ({ extractDocumentText: mocks.extract }))
vi.mock('@/lib/foods', () => ({ fetchFoods: mocks.fetchFoods }))
vi.mock('@/lib/dishes', () => ({ fetchDishes: mocks.fetchDishes }))
vi.mock('@/lib/dietImportJob', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dietImportJob')>()),
  startImportJob: mocks.startJob,
  addChunks: mocks.addChunks,
  fetchChunks: mocks.fetchChunks,
  runChunk: mocks.runChunk,
  deleteImportJob: mocks.deleteJob,
}))

import { AutoImportProvider } from './AutoImportProvider'
import { useAutoImport } from './useAutoImport'

// Servidor de mentira: guarda los trozos y, al lanzarlos, los deja hechos con las respuestas del modo falso.
let rows: ChunkRow[] = []
let answers: Partial<Record<ChunkRow['kind'], string>> = {}
function installFakeServer() {
  rows = []
  mocks.startJob.mockResolvedValue({ data: 'job-1', error: null })
  mocks.addChunks.mockImplementation(async (_h: string, _j: string, specs: Array<{ kind: ChunkRow['kind']; week: ChunkRow['week']; position: number }>) => {
    const created = specs.map((spec, index): ChunkRow => ({
      id: `c${rows.length + index}`, kind: spec.kind, week: spec.week, position: spec.position,
      status: 'queued', attempts: 0, answer: null, error: null, retryAfter: null, updatedAt: new Date().toISOString(),
    }))
    rows = [...rows, ...created]
    return { data: created, error: null }
  })
  mocks.fetchChunks.mockImplementation(async () => ({ data: rows.map((row) => ({ ...row })), error: null }))
  installRunChunk()
}

// Los trozos «se hacen» solos poco después de lanzarlos, con las respuestas del modo falso.
function installRunChunk() {
  mocks.runChunk.mockImplementation(async (chunkId: string) => {
    const row = rows.find((item) => item.id === chunkId)
    if (!row) return { kind: 'error', message: 'sin trozo' }
    row.status = 'running'
    setTimeout(() => {
      row.status = 'done'
      row.answer = answers[row.kind] ?? answerForFake(row.kind)
    }, 0)
    return { kind: 'started' }
  })
}

function Starter() {
  const { state, start, cancel, consume, resume, retrySame } = useAutoImport()
  return (
    <div>
      <p data-testid="phase">{state.phase}</p>
      {state.phase !== 'idle' && <p data-testid="file">{state.fileName}</p>}
      {state.phase !== 'idle' && <p data-testid="phases">{(state.phases ?? []).map((item) => `${item.label}=${item.status}`).join('|')}</p>}
      {state.phase === 'failed' && <p data-testid="kind">{`${state.kind}/${String(state.canResume)}/${String(state.canRetrySame)}`}</p>}
      <button onClick={resume}>Reanudar</button>
      <button onClick={retrySame}>Mismo archivo</button>
      {state.phase === 'failed' && <p>{state.message}</p>}
      {state.phase === 'failed' && <p data-testid="partial">{String(state.partialJson !== null)}</p>}
      <button onClick={() => start(new File(['x'], 'dieta.pdf'), CATALOG)}>Subir</button>
      <button onClick={cancel}>Cancelar</button>
      <button onClick={consume}>Consumir</button>
    </div>
  )
}

function Screen({ maxJobMs }: { maxJobMs?: number }) {
  const [shown, setShown] = useState(true)
  return (
    <AutoImportProvider pollMs={5} maxJobMs={maxJobMs}>
      {shown ? <Starter /> : <Reader />}
      <button onClick={() => setShown(false)}>Salir de la pantalla</button>
    </AutoImportProvider>
  )
}
function Reader() {
  return <p data-testid="phase">{useAutoImport().state.phase}</p>
}

const phase = () => screen.getByTestId('phase').textContent

beforeEach(() => {
  mocks.household = 'h1'
  mocks.status = 'signedIn'
  answers = {}
  localStorage.clear()
  for (const mock of [mocks.extract, mocks.startJob, mocks.addChunks, mocks.fetchChunks, mocks.runChunk, mocks.deleteJob, mocks.fetchFoods, mocks.fetchDishes]) mock.mockReset()
  mocks.fetchFoods.mockResolvedValue({ data: CATALOG.foods, error: null })
  mocks.fetchDishes.mockResolvedValue({ data: CATALOG.dishes, error: null })
  mocks.extract.mockResolvedValue({ data: 'texto de la dieta '.repeat(20), error: null })
  installFakeServer()
})

describe('AutoImportProvider', () => {
  describe('reenganche tras recargar (mejora 63 B)', () => {
    const KEY = 'diet-import-job'

    it('al empezar guarda lo necesario y al terminar lo borra', async () => {
      const user = userEvent.setup()
      mocks.runChunk.mockResolvedValue({ kind: 'started' })
      render(<Screen />)
      await user.click(screen.getByRole('button', { name: 'Subir' }))
      await waitFor(() => expect(localStorage.getItem(KEY)).not.toBeNull())
      expect(JSON.parse(localStorage.getItem(KEY) ?? '')).toMatchObject({ householdId: 'h1', jobId: 'job-1', fileName: 'dieta.pdf' })
      await user.click(screen.getByRole('button', { name: 'Cancelar' }))
      expect(localStorage.getItem(KEY)).toBeNull()
    })

    it('cuando acaba bien tampoco queda guardado', async () => {
      const user = userEvent.setup()
      render(<Screen />)
      await user.click(screen.getByRole('button', { name: 'Subir' }))
      await waitFor(() => expect(phase()).toBe('ready'))
      expect(localStorage.getItem(KEY)).toBeNull()
    })

    // Recargar la app no ejecuta la limpieza del proveedor: se simula quitando el montaje y devolviendo lo guardado.
    async function reload(until: () => boolean) {
      const user = userEvent.setup()
      const first = render(<Screen />)
      await user.click(screen.getByRole('button', { name: 'Subir' }))
      await waitFor(until)
      const kept = localStorage.getItem(KEY) ?? ''
      first.unmount()
      localStorage.setItem(KEY, kept)
      mocks.deleteJob.mockClear()
      installRunChunk()
      render(<Screen />)
    }

    it('con el índice sin resolver, retoma el sondeo y llega a «lista»', async () => {
      mocks.runChunk.mockResolvedValue({ kind: 'started' })
      await reload(() => rows.length === 1)
      await waitFor(() => expect(phase()).toBe('ready'))
      expect(screen.getByTestId('phase')).toBeInTheDocument()
    })

    it('con trozos ya hechos y otros por hacer, los casa con su especificación y llega a «lista»', async () => {
      await reload(() => rows.length > 1)
      await waitFor(() => expect(phase()).toBe('ready'))
      expect(mocks.deleteJob).toHaveBeenCalledWith('job-1')
      expect(localStorage.getItem(KEY)).toBeNull()
    })

    it('al retomar enseña el archivo de la importación', async () => {
      mocks.runChunk.mockResolvedValue({ kind: 'started' })
      await reload(() => rows.length === 1)
      await waitFor(() => expect(screen.getByTestId('file')).toHaveTextContent('dieta.pdf'))
    })

    it('si el trabajo ya no existe en el servidor, se olvida sin avisar', async () => {
      localStorage.setItem(KEY, JSON.stringify({ householdId: 'h1', jobId: 'viejo', text: 'texto', fileName: 'a.pdf', startedAt: Date.now() }))
      render(<Screen />)
      await waitFor(() => expect(localStorage.getItem(KEY)).toBeNull())
      expect(phase()).toBe('idle')
    })

    it('lo de otra casa no se retoma', async () => {
      localStorage.setItem(KEY, JSON.stringify({ householdId: 'h2', jobId: 'otro', text: 'texto', fileName: 'a.pdf', startedAt: Date.now() }))
      render(<Screen />)
      await waitFor(() => expect(localStorage.getItem(KEY)).toBeNull())
      expect(mocks.fetchChunks).not.toHaveBeenCalled()
      expect(phase()).toBe('idle')
    })

    it('sin red al leer el trabajo no lo olvida: se reintenta en el próximo arranque', async () => {
      localStorage.setItem(KEY, JSON.stringify({ householdId: 'h1', jobId: 'j', text: 'texto', fileName: 'a.pdf', startedAt: Date.now() }))
      mocks.fetchChunks.mockResolvedValue({ data: null, error: { message: 'sin red' } })
      render(<Screen />)
      await waitFor(() => expect(mocks.fetchChunks).toHaveBeenCalled())
      expect(localStorage.getItem(KEY)).not.toBeNull()
      expect(phase()).toBe('idle')
    })
  })

  it('llega a «lista» con las respuestas y borra el trabajo', async () => {
    const user = userEvent.setup()
    render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    await waitFor(() => expect(phase()).toBe('ready'))
    expect(mocks.deleteJob).toHaveBeenCalledWith('job-1')
    await user.click(screen.getByRole('button', { name: 'Consumir' }))
    expect(phase()).toBe('idle')
  })

  type SpecLike = { kind: string; complement?: boolean; dishes: string[]; foods: string[] }
  const complementCalls = () =>
    mocks.addChunks.mock.calls.filter(([, , specs]) => (specs as SpecLike[]).some((spec) => spec.complement || spec.kind === 'foods'))
  const complementRowIds = () => rows.filter((row) => row.position >= 4).map((row) => row.id)

  it('pide una sola petición final de complementos (platos + alimentos, con el documento) y llega a «lista»', async () => {
    const user = userEvent.setup()
    render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    await waitFor(() => expect(phase()).toBe('ready'))
    const calls = complementCalls()
    expect(calls).toHaveLength(1)
    const specs = calls[0][2] as SpecLike[]
    expect(specs).toHaveLength(1)
    expect(specs[0]).toMatchObject({ kind: 'dishes', complement: true, dishes: [FAKE_EXTRA_DISH] })
    expect(specs[0].foods).toEqual(expect.arrayContaining(['Lentejas']))
    // Mismo número de peticiones que antes: índice, fijas, semana, recetas y un único trozo final.
    expect(rows).toHaveLength(5)
    const prompt = String(mocks.runChunk.mock.calls.find(([id]) => id === complementRowIds()[0])?.[1])
    expect(prompt).toContain('PARTE: lo que falta')
    expect(prompt).toContain(`- ${FAKE_EXTRA_DISH}`)
    expect(prompt).toContain('texto de la dieta')
  })

  it('sin platos que faltar, el trozo final es el de alimentos de siempre y no lleva el documento', async () => {
    // Que el complemento con documento no quepa y se pidan solo los alimentos se prueba en planComplement (dietChunks.test.ts).
    answers = { week: JSON.stringify({ comidas: [{ comida: 'almuerzo', semana: 1, dia: 'lunes', libre: true, opciones: [] }] }) }
    const user = userEvent.setup()
    render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    await waitFor(() => expect(phase()).toBe('ready'))
    const specs = complementCalls()[0][2] as SpecLike[]
    expect(specs.map((spec) => spec.kind)).toEqual(['foods'])
    const prompt = String(mocks.runChunk.mock.calls.find(([id]) => id === rows[rows.length - 1].id)?.[1])
    expect(prompt).not.toContain('texto de la dieta')
  })

  it('si no se puede crear el trozo de complemento, la importación termina igualmente', async () => {
    const original = mocks.addChunks.getMockImplementation()!
    mocks.addChunks.mockImplementation(async (h: string, j: string, specs: SpecLike[]) =>
      specs.some((spec) => spec.complement || spec.kind === 'foods') ? { data: null, error: { message: 'check violation' } } : original(h, j, specs),
    )
    const user = userEvent.setup()
    render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    await waitFor(() => expect(phase()).toBe('ready'))
  })

  it('un error de la función en el complemento no tumba la importación', async () => {
    const original = mocks.runChunk.getMockImplementation()!
    mocks.runChunk.mockImplementation(async (chunkId: string, prompt: string) =>
      String(prompt).includes('PARTE: lo que falta')
        ? { kind: 'error', message: 'Hoy ya se ha usado todo el cupo gratuito de Gemini.' }
        : original(chunkId, prompt),
    )
    const user = userEvent.setup()
    render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    await waitFor(() => expect(phase()).toBe('ready'))
    expect(mocks.runChunk.mock.calls.some(([, prompt]) => String(prompt).includes('PARTE: lo que falta'))).toBe(true)
  })

  it('un complemento que no valida ni tras la corrección no tumba la importación', async () => {
    const original = mocks.runChunk.getMockImplementation()!
    mocks.runChunk.mockImplementation(async (chunkId: string, prompt: string) => {
      const outcome = await original(chunkId, prompt)
      if (String(prompt).includes('PARTE: lo que falta')) setTimeout(() => { const row = rows.find((item) => item.id === chunkId); if (row) row.answer = 'no es json' }, 1)
      return outcome
    })
    const user = userEvent.setup()
    render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    await waitFor(() => expect(phase()).toBe('ready'))
  })

  it('un error de la función llega a «fallo» con su mensaje', async () => {
    mocks.runChunk.mockResolvedValue({ kind: 'error', message: 'Hoy ya se ha usado todo el cupo gratuito de Gemini.' })
    const user = userEvent.setup()
    render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    expect(await screen.findByText(/cupo gratuito/)).toBeInTheDocument()
    expect(phase()).toBe('failed')
  })

  it('un error al leer el documento da «fallo» sin crear trabajo', async () => {
    mocks.extract.mockResolvedValue({ data: null, error: { message: 'El archivo pasa de 10 MB.' } })
    const user = userEvent.setup()
    render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    expect(await screen.findByText('El archivo pasa de 10 MB.')).toBeInTheDocument()
    expect(mocks.startJob).not.toHaveBeenCalled()
  })

  it('un trozo inválido se corrige una vez y, si sigue mal, falla con «invalid»', async () => {
    answers = { dishes: '{"platos_nuevos":[]}' }
    const user = userEvent.setup()
    render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    expect(await screen.findByText(/ni tras corregirla/)).toBeInTheDocument()
    const dishCalls = mocks.runChunk.mock.calls.filter(([, prompt]) => String(prompt).includes('Tu respuesta anterior'))
    expect(dishCalls).toHaveLength(1)
  })

  it('subir dos veces seguidas no crea dos trabajos', async () => {
    const user = userEvent.setup()
    render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    await waitFor(() => expect(phase()).toBe('ready'))
    expect(mocks.startJob).toHaveBeenCalledTimes(1)
  })

  it('salir de la pantalla que lo empezó no para la importación', async () => {
    const user = userEvent.setup()
    render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    await user.click(screen.getByRole('button', { name: 'Salir de la pantalla' }))
    await waitFor(() => expect(phase()).toBe('ready'))
  })

  it('cancelar borra el trabajo y vuelve a reposo', async () => {
    mocks.runChunk.mockResolvedValue({ kind: 'started' })
    const user = userEvent.setup()
    render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    await waitFor(() => expect(mocks.fetchChunks).toHaveBeenCalled())
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(phase()).toBe('idle')
    expect(mocks.deleteJob).toHaveBeenCalledWith('job-1')
  })

  it('cambiar de casa cancela y borra el trabajo', async () => {
    mocks.runChunk.mockResolvedValue({ kind: 'started' })
    const user = userEvent.setup()
    const { rerender } = render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    await waitFor(() => expect(mocks.fetchChunks).toHaveBeenCalled())
    mocks.household = 'h2'
    await act(async () => rerender(<Screen />))
    expect(phase()).toBe('idle')
    expect(mocks.deleteJob).toHaveBeenCalledWith('job-1')
  })

  it('tres fallos de red seguidos al sondear dan «fallo»', async () => {
    mocks.fetchChunks.mockResolvedValue({ data: null, error: { message: 'Gemini no responde ahora mismo.' } })
    const user = userEvent.setup()
    render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    expect(await screen.findByText(/Gemini no responde/)).toBeInTheDocument()
    expect(mocks.fetchChunks).toHaveBeenCalledTimes(3)
  })

  it('un error al crear el trabajo da «fallo»', async () => {
    mocks.startJob.mockResolvedValue({ data: null, error: { message: 'No hemos podido preparar la importación.' } })
    const user = userEvent.setup()
    render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    expect(await screen.findByText(/preparar la importación/)).toBeInTheDocument()
  })

  it('salir de la pantalla durante «Leyendo el documento…» no pierde la importación', async () => {
    let finishReading: (value: unknown) => void = () => undefined
    mocks.extract.mockReturnValue(new Promise((resolve) => (finishReading = resolve)))
    const user = userEvent.setup()
    render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    expect(phase()).toBe('reading')
    await user.click(screen.getByRole('button', { name: 'Salir de la pantalla' }))
    await act(async () => finishReading({ data: 'texto de la dieta '.repeat(20), error: null }))
    await waitFor(() => expect(phase()).toBe('ready'))
  })

  it('una pérdida pasajera de la casa (la sesión se recarga) no cancela la importación', async () => {
    let finishReading: (value: unknown) => void = () => undefined
    mocks.extract.mockReturnValue(new Promise((resolve) => (finishReading = resolve)))
    const user = userEvent.setup()
    const { rerender } = render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    mocks.status = 'loading'
    mocks.household = undefined
    await act(async () => rerender(<Screen />))
    mocks.status = 'signedIn'
    mocks.household = 'h1'
    await act(async () => rerender(<Screen />))
    expect(phase()).toBe('reading')
    await act(async () => finishReading({ data: 'texto de la dieta '.repeat(20), error: null }))
    await waitFor(() => expect(phase()).toBe('ready'))
  })

  it('cerrar sesión cancela la importación', async () => {
    mocks.runChunk.mockResolvedValue({ kind: 'started' })
    const user = userEvent.setup()
    const { rerender } = render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    await waitFor(() => expect(mocks.fetchChunks).toHaveBeenCalled())
    mocks.status = 'signedOut'
    mocks.household = undefined
    await act(async () => rerender(<Screen />))
    expect(phase()).toBe('idle')
    expect(mocks.deleteJob).toHaveBeenCalledWith('job-1')
  })

  it('un trozo que se queda «en marcha» para siempre acaba en fallo por el tope de tiempo', async () => {
    mocks.runChunk.mockResolvedValue({ kind: 'started' })
    const user = userEvent.setup()
    render(<Screen maxJobMs={60} />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    expect(await screen.findByText(/Gemini no responde/)).toBeInTheDocument()
    expect(mocks.deleteJob).toHaveBeenCalledWith('job-1')
  })

  it('un fallo inesperado al sondear da «fallo» en vez de cortar el sondeo', async () => {
    mocks.fetchChunks.mockRejectedValue(new Error('boom'))
    const user = userEvent.setup()
    render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    expect(await screen.findByText(/Gemini no responde/)).toBeInTheDocument()
    expect(phase()).toBe('failed')
  })

  it('un fallo inesperado al preparar la importación da «fallo»', async () => {
    mocks.startJob.mockRejectedValue(new Error('boom'))
    const user = userEvent.setup()
    render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    expect(await screen.findByText(/Gemini no responde/)).toBeInTheDocument()
  })

  it('un documento que no cabe en el prompt falla antes de crear el trabajo', async () => {
    mocks.extract.mockResolvedValue({ data: 'a'.repeat(90_000), error: null })
    const user = userEvent.setup()
    render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    expect(await screen.findByText(/demasiado largo/)).toBeInTheDocument()
    expect(mocks.startJob).not.toHaveBeenCalled()
  })

  it('si los prompts de los trozos no caben, falla con el mismo mensaje y borra el trabajo', async () => {
    // El índice cabe (sin catálogo extra), pero los trozos añaden el prompt base y la lista de platos.
    mocks.extract.mockResolvedValue({ data: 'a'.repeat(78_500), error: null })
    const user = userEvent.setup()
    render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    expect(await screen.findByText(/demasiado largo/)).toBeInTheDocument()
    expect(mocks.deleteJob).toHaveBeenCalledWith('job-1')
  })

  it('el reintento de un trozo corregido relanza la corrección, no el prompt original', async () => {
    answers = { dishes: '{"platos_nuevos":[]}' }
    const user = userEvent.setup()
    render(<Screen />)
    await user.click(screen.getByRole('button', { name: 'Subir' }))
    await screen.findByText(/ni tras corregirla/)
    const dishPrompts = mocks.runChunk.mock.calls.map(([, prompt]) => String(prompt)).filter((prompt) => prompt.includes('PARTE: recetas'))
    expect(dishPrompts.filter((prompt) => prompt.includes('Tu respuesta anterior'))).toHaveLength(1)
  })

  describe('fallo con salida barata', () => {
    const FAIL_WEEK = { on: false }
    beforeEach(() => {
      FAIL_WEEK.on = false
      const original = mocks.runChunk.getMockImplementation()!
      mocks.runChunk.mockImplementation(async (chunkId: string, prompt: string) => {
        const row = rows.find((item) => item.id === chunkId)
        if (row && row.kind === 'week' && FAIL_WEEK.on) {
          row.status = 'failed'
          row.error = 'rate'
          return { kind: 'started' }
        }
        return original(chunkId, prompt)
      })
    })

    it('mientras trabaja informa de archivo y fases de usuario', async () => {
      const user = userEvent.setup()
      render(<Screen />)
      await user.click(screen.getByRole('button', { name: 'Subir' }))
      expect(screen.getByTestId('file')).toHaveTextContent('dieta.pdf')
      await waitFor(() => expect(screen.getByTestId('phases').textContent).toContain('Semana 1='))
      expect(screen.getByTestId('phases').textContent).toMatch(/^Leyendo el documento=done\|/)
      await waitFor(() => expect(phase()).toBe('ready'))
    })

    it('un trozo esencial sin cupo por minuto conserva el trabajo; reintentar pide solo lo que falta', async () => {
      FAIL_WEEK.on = true
      const user = userEvent.setup()
      render(<Screen />)
      await user.click(screen.getByRole('button', { name: 'Subir' }))
      await waitFor(() => expect(phase()).toBe('failed'))
      expect(screen.getByTestId('kind')).toHaveTextContent('transient/true/true')
      expect(screen.getByTestId('phases').textContent).toContain('Semana 1=failed')
      // El trabajo no se borra: los trozos buenos siguen en el servidor.
      expect(mocks.deleteJob).not.toHaveBeenCalled()
      const doneBefore = rows.filter((row) => row.status === 'done').map((row) => row.id)
      expect(doneBefore.length).toBeGreaterThan(0)
      const callsBefore = mocks.runChunk.mock.calls.length

      FAIL_WEEK.on = false
      await user.click(screen.getByRole('button', { name: 'Reanudar' }))
      await waitFor(() => expect(phase()).toBe('ready'))
      // Solo se volvió a pedir la semana (fila nueva) y lo que dependía de ella; nada de lo bueno se repitió.
      const relaunched = mocks.runChunk.mock.calls.slice(callsBefore).map(([id]) => id)
      for (const id of doneBefore) expect(relaunched).not.toContain(id)
      expect(mocks.startJob).toHaveBeenCalledTimes(1)
      expect(rows.filter((row) => row.kind === 'week').length).toBe(2)
      expect(mocks.deleteJob).toHaveBeenCalledWith('job-1')
    })

    it('sin cupo diario no hay reintento: se borra el trabajo y no se ofrece reanudar ni repetir', async () => {
      mocks.runChunk.mockResolvedValue({ kind: 'error', message: 'Hoy ya se ha usado todo el cupo gratuito de Gemini.', reason: 'household_daily' })
      const user = userEvent.setup()
      render(<Screen />)
      await user.click(screen.getByRole('button', { name: 'Subir' }))
      await waitFor(() => expect(phase()).toBe('failed'))
      expect(screen.getByTestId('kind')).toHaveTextContent('daily/false/false')
      expect(mocks.deleteJob).toHaveBeenCalledWith('job-1')
      await user.click(screen.getByRole('button', { name: 'Mismo archivo' }))
      expect(phase()).toBe('failed')
      expect(mocks.startJob).toHaveBeenCalledTimes(1)
    })

    it('un fallo del archivo no ofrece repetirlo', async () => {
      mocks.extract.mockResolvedValue({ data: null, error: { message: 'El archivo pasa de 10 MB.' } })
      const user = userEvent.setup()
      render(<Screen />)
      await user.click(screen.getByRole('button', { name: 'Subir' }))
      await waitFor(() => expect(phase()).toBe('failed'))
      expect(screen.getByTestId('kind')).toHaveTextContent('file/false/false')
    })

    it('«Reintentar con el mismo archivo» arranca de nuevo sin volver a elegirlo', async () => {
      mocks.runChunk.mockResolvedValueOnce({ kind: 'error', message: 'Gemini no responde ahora mismo.', reason: 'busy' })
      const user = userEvent.setup()
      render(<Screen />)
      await user.click(screen.getByRole('button', { name: 'Subir' }))
      await waitFor(() => expect(phase()).toBe('failed'))
      expect(screen.getByTestId('kind')).toHaveTextContent('transient/false/true')
      // Con el índice sin leer no hay nada que conservar: el trabajo se borra.
      expect(mocks.deleteJob).toHaveBeenCalledWith('job-1')
      mocks.startJob.mockResolvedValue({ data: 'job-2', error: null })
      // El servidor de mentira es uno solo: el trabajo borrado se lleva sus trozos.
      rows = []
      await user.click(screen.getByRole('button', { name: 'Mismo archivo' }))
      await waitFor(() => expect(phase()).toBe('ready'))
      expect(mocks.extract).toHaveBeenCalledTimes(2)
      expect(mocks.extract.mock.calls[1][0]).toBe(mocks.extract.mock.calls[0][0])
    })

    it('descartar o cancelar un fallo con trabajo conservado lo borra del servidor', async () => {
      FAIL_WEEK.on = true
      const user = userEvent.setup()
      render(<Screen />)
      await user.click(screen.getByRole('button', { name: 'Subir' }))
      await waitFor(() => expect(phase()).toBe('failed'))
      expect(mocks.deleteJob).not.toHaveBeenCalled()
      await user.click(screen.getByRole('button', { name: 'Consumir' }))
      expect(mocks.deleteJob).toHaveBeenCalledWith('job-1')
      expect(phase()).toBe('idle')
    })
  })
})
