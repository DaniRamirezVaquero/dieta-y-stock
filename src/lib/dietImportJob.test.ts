import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ from: vi.fn(), invoke: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from: mocks.from, functions: { invoke: mocks.invoke } } }))

import { addChunks, deleteImportJob, fetchChunks, importFailureMessage, runChunk, startImportJob } from './dietImportJob'

// Cadena de PostgREST: cada método devuelve la propia cadena y esperarla da `result`.
function chain(result: unknown) {
  const calls: Array<[string, unknown[]]> = []
  const proxy: unknown = new Proxy(
    {},
    {
      get(_target, name: string) {
        if (name === 'then') return (resolve: (value: unknown) => void) => resolve(result)
        return (...args: unknown[]) => {
          calls.push([name, args])
          return proxy
        }
      },
    },
  )
  return { proxy, calls }
}

const dbRow = { id: 'c1', kind: 'week', week: 2, position: 2, status: 'done', attempts: 1, answer: '{}', error: null, retry_after: null, updated_at: '2026-11-11T12:00:00Z' }

beforeEach(() => {
  mocks.from.mockReset()
  mocks.invoke.mockReset()
})

describe('startImportJob', () => {
  it('crea el trabajo; los viejos los borra el servidor', async () => {
    const created = chain({ data: { id: 'job-1' }, error: null })
    mocks.from.mockReturnValueOnce(created.proxy)
    expect(await startImportJob('h1')).toEqual({ data: 'job-1', error: null })
    expect(mocks.from).toHaveBeenCalledTimes(1)
    expect(created.calls[0]).toEqual(['insert', [{ household_id: 'h1' }]])
  })

  it('si falla el alta, da un mensaje', async () => {
    mocks.from.mockReturnValueOnce(chain({ data: null, error: { message: 'x' } }).proxy)
    expect((await startImportJob('h1')).error?.message).toContain('preparar la importación')
  })
})

describe('addChunks y fetchChunks', () => {
  it('crea los trozos y los devuelve con forma de la app', async () => {
    const insert = chain({ data: [dbRow], error: null })
    mocks.from.mockReturnValueOnce(insert.proxy)
    const result = await addChunks('h1', 'j1', [{ kind: 'week', week: 2, position: 2, dishes: [], foods: [] }])
    expect(result.data).toEqual([{ id: 'c1', kind: 'week', week: 2, position: 2, status: 'done', attempts: 1, answer: '{}', error: null, retryAfter: null, updatedAt: '2026-11-11T12:00:00Z' }])
    expect(insert.calls[0][1]).toEqual([[{ household_id: 'h1', job_id: 'j1', kind: 'week', week: 2, position: 2 }]])
  })

  it('fallo al crear trozos', async () => {
    mocks.from.mockReturnValueOnce(chain({ data: null, error: { message: 'x' } }).proxy)
    expect((await addChunks('h1', 'j1', [])).error).not.toBeNull()
  })

  it('lee los trozos de un trabajo y, si falla, da el mensaje por defecto', async () => {
    mocks.from.mockReturnValueOnce(chain({ data: [dbRow], error: null }).proxy)
    expect((await fetchChunks('j1')).data).toHaveLength(1)
    mocks.from.mockReturnValueOnce(chain({ data: null, error: { message: 'x' } }).proxy)
    expect((await fetchChunks('j1')).error?.message).toContain('Gemini no responde')
  })
})

const httpError = (body: unknown) => new FunctionsHttpError(new Response(JSON.stringify(body), { status: 429 }))

describe('runChunk', () => {
  it('202 → started', async () => {
    mocks.invoke.mockResolvedValue({ data: { status: 'running' }, error: null })
    expect(await runChunk('c1', 'p')).toEqual({ kind: 'started' })
    expect(mocks.invoke).toHaveBeenCalledWith('diet-import-chunk', { body: { chunkId: 'c1', prompt: 'p' } })
  })
  it('429 rate → espera', async () => {
    mocks.invoke.mockResolvedValue({ data: null, error: httpError({ error: 'rate', retryAfter: 23 }) })
    expect(await runChunk('c1', 'p')).toEqual({ kind: 'wait', seconds: 23 })
  })
  it('409 already_running → busy', async () => {
    mocks.invoke.mockResolvedValue({ data: null, error: httpError({ error: 'already_running' }) })
    expect(await runChunk('c1', 'p')).toEqual({ kind: 'busy' })
  })
  it('cuota y no configurado → mensaje concreto', async () => {
    mocks.invoke.mockResolvedValue({ data: null, error: httpError({ error: 'household_daily' }) })
    expect(await runChunk('c1', 'p')).toMatchObject({ kind: 'error', message: expect.stringContaining('cupo gratuito') })
    mocks.invoke.mockResolvedValue({ data: null, error: httpError({ error: 'not_configured' }) })
    expect(await runChunk('c1', 'p')).toMatchObject({ kind: 'error', message: expect.stringContaining('no está activada') })
  })
  it('cuerpo ilegible o error de red → Gemini no responde', async () => {
    mocks.invoke.mockResolvedValue({ data: null, error: new FunctionsHttpError(new Response('no json', { status: 500 })) })
    expect(await runChunk('c1', 'p')).toMatchObject({ kind: 'error', message: expect.stringContaining('Gemini no responde') })
    mocks.invoke.mockResolvedValue({ data: null, error: new FunctionsFetchError(new Error('red')) })
    expect(await runChunk('c1', 'p')).toMatchObject({ kind: 'error', message: expect.stringContaining('Gemini no responde') })
  })
})

describe('deleteImportJob e importFailureMessage', () => {
  it('borra el trabajo por id', async () => {
    const del = chain({ error: null })
    mocks.from.mockReturnValueOnce(del.proxy)
    await deleteImportJob('j1')
    expect(del.calls).toEqual([['delete', []], ['eq', ['id', 'j1']]])
  })

  it.each([
    ['not_configured', 'no está activada'],
    ['daily', 'cupo gratuito'],
    ['household_model_daily', 'cupo gratuito'],
    ['too_long', 'demasiado largo para Gemini'],
    ['document_too_long', 'documento es demasiado largo'],
    ['household_daily', 'cupo gratuito'],
    ['job_budget', 'demasiados intentos'],
    ['blocked', 'no ha podido leer'],
    ['invalid', 'ni tras corregirla'],
    ['busy', 'Gemini no responde'],
    ['cualquier-otra', 'Gemini no responde'],
  ])('%s → %s', (reason, text) => {
    expect(importFailureMessage(reason)).toContain(text)
  })
})
