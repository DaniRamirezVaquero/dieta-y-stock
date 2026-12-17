import { describe, expect, it } from 'vitest'
import type { ChunkRow } from '@/lib/dietImportJob'
import { foodDataSpecs } from '@/lib/foodData'
import { nextFoodDataSteps, type FoodDataMemo } from '@/lib/foodDataRun'

const NOW = Date.parse('2026-01-01T10:00:00Z')
const spec = foodDataSpecs([{ name: 'Kéfir', units: [] }])[0]
const memo = (extra: Partial<FoodDataMemo> = {}): Record<string, FoodDataMemo> => ({ c1: { spec, prompt: 'P', fixSent: false, ...extra } })
const row = (change: Partial<ChunkRow> = {}): ChunkRow => ({
  id: 'c1', kind: 'foods', week: null, position: 0, status: 'queued', attempts: 0, answer: null, error: null, retryAfter: null,
  updatedAt: new Date(NOW).toISOString(), ...change,
})
const GOOD = '{"alimentos_nuevos":[{"nombre":"Kéfir","kcal":61,"proteina":3.3,"hidratos":4,"grasa":3.5}]}'
const run = (rows: ChunkRow[], extra: Partial<FoodDataMemo> = {}, inFlight: string[] = []) =>
  nextFoodDataSteps({ rows, memo: memo(extra), inFlight: new Set(inFlight), now: NOW })

describe('nextFoodDataSteps', () => {
  it('lanza el trozo en cola y espera si no vence', () => {
    expect(run([row()])).toEqual([{ kind: 'run', chunkId: 'c1', prompt: 'P' }])
    expect(run([row({ retryAfter: new Date(NOW + 60_000).toISOString() })])).toEqual([])
    expect(run([row()], {}, ['c1'])).toEqual([])
  })
  it('termina con los datos cuando la respuesta valida', () => {
    const [step] = run([row({ status: 'done', answer: GOOD })])
    expect(step.kind).toBe('finish')
    if (step.kind === 'finish') expect(step.data.get('kefir')?.macros?.kcal).toBe(61)
  })
  it('pide una corrección y, si vuelve a fallar, falla', () => {
    const bad = row({ status: 'done', answer: 'no es json' })
    expect(run([bad])[0]).toMatchObject({ kind: 'run', chunkId: 'c1' })
    expect(run([bad], { fixSent: true })).toEqual([{ kind: 'fail', reason: 'invalid' }])
  })
  it('un trozo fallido del servidor falla con su motivo; uno colgado se relanza', () => {
    expect(run([row({ status: 'failed', error: 'daily' })])).toEqual([{ kind: 'fail', reason: 'daily' }])
    const stale = row({ status: 'running', updatedAt: new Date(NOW - 10 * 60_000).toISOString() })
    expect(run([stale])).toEqual([{ kind: 'run', chunkId: 'c1', prompt: 'P' }])
  })
  it('una fila sin memo falla en seguida, sin esperar al tope de tiempo', () => {
    expect(run([row({ id: 'otra' })])).toEqual([{ kind: 'fail', reason: 'invalid' }])
  })
  it('relanza la corrección vigente en un reintento', () => {
    expect(run([row()], { active: 'FIX' })).toEqual([{ kind: 'run', chunkId: 'c1', prompt: 'FIX' }])
  })
})
