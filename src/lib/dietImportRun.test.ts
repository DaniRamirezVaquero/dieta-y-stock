import { describe, expect, it } from 'vitest'
import { answerForFake, FAKE_EXTRA_DISH } from '../../supabase/functions/_shared/fakeAnswers.ts'
import type { ChunkSpec, Outline } from './dietChunks'
import type { ChunkRow } from './dietImportJob'
import { MAX_PARALLEL, nextSteps, type ChunkMemo } from './dietImportRun'
import { MAX_PROMPT_CHARS, STALE_RUNNING_MS } from '../../supabase/functions/_shared/limits.ts'
import { dish, food } from './dietTestKit'

const NOW = Date.parse('2026-11-11T12:00:00Z')
const OUTLINE: Outline = { nombre: 'Dieta de prueba', semanas: 1, platos: ['Lentejas estofadas de prueba'] }

const row = (id: string, kind: ChunkRow['kind'], patch: Partial<ChunkRow> = {}): ChunkRow => ({
  id, kind, week: kind === 'week' ? 1 : null, position: 0, status: 'queued', attempts: 0, answer: null, error: null, retryAfter: null, updatedAt: '2026-11-11T11:59:00Z', ...patch,
})
const spec = (kind: ChunkSpec['kind'], dishes: string[] = []): ChunkSpec => ({ kind, week: kind === 'week' ? 1 : null, position: 0, dishes, foods: [] })
const memoFor = (rows: ChunkRow[], fixSent: string[] = []): Record<string, ChunkMemo> =>
  Object.fromEntries(
    rows.map((item) => [item.id, { spec: spec(item.kind, item.kind === 'dishes' ? OUTLINE.platos : []), prompt: `prompt-${item.id}`, fixSent: fixSent.includes(item.id) }]),
  )
const done = (id: string, kind: ChunkRow['kind']) => row(id, kind, { status: 'done', answer: answerForFake(kind) })
// Catálogo con los alimentos que usan las respuestas falsas: así no falta ninguno.
const FAKE_UNITS: Record<string, string> = { Cebolla: 'ud', 'Aceite de oliva virgen extra': 'cucharada' }
const FAKE_FOODS = ['Pan integral', 'Pan de centeno', 'Tomate', 'Lentejas', 'Zanahoria', 'Cebolla', 'Aceite de oliva virgen extra'].map((name, index) =>
  food(`f${index}`, name, FAKE_UNITS[name] ? [[`u${index}`, FAKE_UNITS[name], 10]] : []),
)
const input = (rows: ChunkRow[], extra: Partial<Parameters<typeof nextSteps>[0]> = {}) => ({
  rows, memo: memoFor(rows), outline: OUTLINE, inFlight: new Set<string>(), now: NOW, catalog: { foods: FAKE_FOODS, dishes: [dish('d0', FAKE_EXTRA_DISH)] }, complementRequested: false, ...extra,
})

describe('nextSteps: trozos en running', () => {
  const justNow = new Date(NOW - 10_000).toISOString()
  const stale = new Date(NOW - STALE_RUNNING_MS - 1000).toISOString()

  it('un running reciente se espera', () => {
    const rows = [row('f', 'fixed', { status: 'running', updatedAt: justNow })]
    expect(nextSteps(input(rows)).steps).toEqual([])
  })

  it('un running caducado (la función murió o no pudo guardar) se relanza con su prompt', () => {
    const rows = [row('f', 'fixed', { status: 'running', updatedAt: stale })]
    expect(nextSteps(input(rows)).steps).toEqual([{ kind: 'run', chunkId: 'f', prompt: 'prompt-f' }])
  })

  it('un running caducado no ocupa sitio en el paralelismo', () => {
    const rows = [
      ...Array.from({ length: MAX_PARALLEL }, (_, index) => row(`s${index}`, 'dishes', { status: 'running', updatedAt: stale })),
    ]
    expect(nextSteps(input(rows)).steps).toHaveLength(MAX_PARALLEL)
  })

  it('un running caducado que ya está en vuelo en este cliente no se duplica', () => {
    const rows = [row('f', 'fixed', { status: 'running', updatedAt: stale })]
    expect(nextSteps(input(rows, { inFlight: new Set(['f']) })).steps).toEqual([])
  })

  it('el reintento tras una corrección relanza la corrección, no el prompt original', () => {
    const rows = [row('d', 'dishes', { status: 'queued' }), row('w', 'week', { status: 'running', updatedAt: stale })]
    const memo = memoFor(rows)
    memo.d = { ...memo.d, fixSent: true, active: 'prompt-corregido' }
    memo.w = { ...memo.w, fixSent: true, active: 'otra-correccion' }
    const prompts = nextSteps(input(rows, { memo })).steps.map((step) => (step.kind === 'run' ? step.prompt : ''))
    expect(prompts).toEqual(['prompt-corregido', 'otra-correccion'])
  })

  it('si la corrección no cabe en el prompt, falla como inválido sin pedirla', () => {
    const rows = [row('d', 'dishes', { status: 'done', answer: '{"platos_nuevos":[]}' })]
    const memo = memoFor(rows)
    memo.d = { ...memo.d, prompt: 'x'.repeat(MAX_PROMPT_CHARS) }
    expect(nextSteps(input(rows, { memo })).steps).toEqual([{ kind: 'fail', reason: 'invalid' }])
  })
})

describe('nextSteps', () => {
  it('lanza el índice en cola', () => {
    const rows = [row('o', 'outline')]
    expect(nextSteps(input(rows, { outline: null })).steps).toEqual([{ kind: 'run', chunkId: 'o', prompt: 'prompt-o' }])
  })

  it('un trozo fallido corta con su motivo', () => {
    const rows = [row('f', 'fixed', { status: 'failed', error: 'daily' })]
    expect(nextSteps(input(rows)).steps).toEqual([{ kind: 'fail', reason: 'daily' }])
  })

  it('índice válido y sin más trozos → outlineReady', () => {
    const rows = [done('o', 'outline')]
    const plan = nextSteps(input(rows, { outline: null }))
    expect(plan.steps).toEqual([{ kind: 'outlineReady', outline: OUTLINE }])
    expect(plan).toMatchObject({ done: 1, total: 1 })
  })

  it('máximo cuatro trozos a la vez, contando los que ya corren', () => {
    const rows = ['a', 'b', 'c', 'd', 'e', 'g'].map((id) => row(id, 'dishes'))
    expect(nextSteps(input(rows)).steps).toHaveLength(MAX_PARALLEL)
    const busy = [row('r', 'week', { status: 'running' }), ...rows]
    expect(nextSteps(input(busy)).steps).toHaveLength(MAX_PARALLEL - 1)
    expect(nextSteps(input(rows, { inFlight: new Set(['a']) })).steps).toHaveLength(MAX_PARALLEL - 1)
  })

  it('un trozo con retryAfter en el futuro espera y lo marca', () => {
    const rows = [row('f', 'fixed', { retryAfter: new Date(NOW + 30_000).toISOString(), error: 'rate' })]
    const plan = nextSteps(input(rows))
    expect(plan).toMatchObject({ steps: [], waiting: true })
    const due = [row('f', 'fixed', { retryAfter: new Date(NOW - 1000).toISOString() })]
    expect(nextSteps(input(due)).steps).toHaveLength(1)
  })

  it('un trozo inválido se corrige una vez con su respuesta anterior', () => {
    const rows = [row('w', 'week', { status: 'done', answer: '{"comidas":[]}' })]
    const [step] = nextSteps(input(rows)).steps
    expect(step).toMatchObject({ kind: 'run', chunkId: 'w' })
    expect(step.kind === 'run' && step.prompt).toContain('Tu respuesta anterior:\n{"comidas":[]}')
    expect(step.kind === 'run' && step.prompt).toContain('Falta la semana 1')
  })

  it('si vuelve a ser inválido tras la corrección, falla con invalid', () => {
    const rows = [row('w', 'week', { status: 'done', answer: '{"comidas":[]}' })]
    const plan = nextSteps(input(rows, { memo: memoFor(rows, ['w']) }))
    expect(plan.steps).toEqual([{ kind: 'fail', reason: 'invalid' }])
  })

  it('todos válidos → une las partes', () => {
    const rows = [done('o', 'outline'), done('f', 'fixed'), done('w', 'week'), done('d', 'dishes')]
    const [step] = nextSteps(input(rows)).steps
    expect(step.kind).toBe('merge')
    expect(step.kind === 'merge' && step.parts).toHaveLength(3)
  })

  it('con trozos en marcha espera sin hacer nada', () => {
    const rows = [done('o', 'outline'), row('f', 'fixed', { status: 'running' })]
    expect(nextSteps(input(rows))).toMatchObject({ steps: [], done: 1, total: 2 })
  })
})

describe('nextSteps: trozo foods', () => {
  const EMPTY = { foods: [], dishes: [dish('d0', FAKE_EXTRA_DISH)] }
  const allDone = () => [done('o', 'outline'), done('f', 'fixed'), done('w', 'week'), done('d', 'dishes')]
  const foodsRow = (patch: Partial<ChunkRow> = {}) => row('x', 'foods', { status: 'done', answer: '{"alimentos_nuevos":[]}', ...patch })
  const withFoods = (rows: ChunkRow[], fixSent: string[] = []) => {
    const memo = memoFor(rows, fixSent)
    memo.x = { spec: { kind: 'foods', week: null, position: 9, dishes: [], foods: ['Kéfir'] }, prompt: 'prompt-x', fixSent: fixSent.includes('x') }
    return memo
  }

  it('con todo hecho y alimentos sin declarar pide el trozo foods, con sus nombres', () => {
    const plan = nextSteps(input(allDone(), { catalog: EMPTY }))
    expect(plan.steps).toHaveLength(1)
    const [step] = plan.steps
    expect(step.kind).toBe('complementNeeded')
    expect(step.kind === 'complementNeeded' && step.foods.map((item) => item.name)).toEqual(expect.arrayContaining(['Pan integral', 'Lentejas']))
  })

  it('pide también los gramos de las unidades que un alimento conocido no tiene', () => {
    const week = row('w', 'week', {
      status: 'done',
      answer: JSON.stringify({
        comidas: [{ comida: 'almuerzo', semana: 1, dia: 'lunes', opciones: [{ nombre: 'A', elementos: [{ alimento: 'Tomate', cantidad: 1, unidad: 'puñado' }] }] }],
      }),
    })
    const [step] = nextSteps(input([done('o', 'outline'), done('f', 'fixed'), week, done('d', 'dishes')])).steps
    expect(step.kind).toBe('complementNeeded')
    expect(step.kind === 'complementNeeded' && step.foods).toContainEqual({ name: 'Tomate', units: ['puñado'] })
  })

  it('si no falta ningún alimento une directamente', () => {
    expect(nextSteps(input(allDone())).steps[0].kind).toBe('merge')
  })

  it('con la fila foods hecha une con su parte y no vuelve a pedir', () => {
    const rows = [...allDone(), foodsRow()]
    const [step] = nextSteps(input(rows, { catalog: EMPTY, memo: withFoods(rows), complementRequested: true })).steps
    expect(step.kind).toBe('merge')
    expect(step.kind === 'merge' && step.parts).toHaveLength(4)
  })

  it('un trozo foods inválido se corrige una vez', () => {
    const rows = [...allDone(), foodsRow({ answer: 'no es json' })]
    const [step] = nextSteps(input(rows, { catalog: EMPTY, memo: withFoods(rows), complementRequested: true })).steps
    expect(step).toMatchObject({ kind: 'run', chunkId: 'x' })
  })

  it('un trozo foods que sigue inválido tras la corrección no tumba la importación', () => {
    const rows = [...allDone(), foodsRow({ answer: 'no es json' })]
    const [step] = nextSteps(input(rows, { catalog: EMPTY, memo: withFoods(rows, ['x']), complementRequested: true })).steps
    expect(step.kind).toBe('merge')
    expect(step.kind === 'merge' && step.parts).toHaveLength(3)
  })

  it('un trozo foods fallido en el servidor se une sin él', () => {
    const rows = [...allDone(), foodsRow({ status: 'failed', answer: null, error: 'daily' })]
    const [step] = nextSteps(input(rows, { catalog: EMPTY, memo: withFoods(rows), complementRequested: true })).steps
    expect(step.kind).toBe('merge')
    expect(step.kind === 'merge' && step.parts).toHaveLength(3)
  })

  it('una fila foods sin memo cuenta como hecha y vacía: no bloquea la unión', () => {
    const rows = [...allDone(), row('x', 'foods')]
    const plan = nextSteps(input(rows, { catalog: EMPTY, memo: memoFor(allDone()), complementRequested: true }))
    expect(plan.steps[0].kind).toBe('merge')
    expect(plan.steps[0].kind === 'merge' && plan.steps[0].parts).toHaveLength(3)
    expect(plan).toMatchObject({ done: 5, total: 5 })
  })

  it('un trozo foods abandonado por el cliente se une sin él', () => {
    const rows = [...allDone(), foodsRow({ status: 'queued', answer: null })]
    const [step] = nextSteps(input(rows, { catalog: EMPTY, memo: withFoods(rows), skipped: new Set(['x']), complementRequested: true })).steps
    expect(step.kind).toBe('merge')
    expect(step.kind === 'merge' && step.parts).toHaveLength(3)
  })

  it('un trozo obligatorio con memo y en skipped sigue tumbando la importación', () => {
    const rows = [...allDone(), row('g', 'dishes', { status: 'failed', error: 'daily' })]
    const memo = { ...memoFor(allDone()), g: { spec: { kind: 'dishes' as const, week: null, position: 9, dishes: ['A'], foods: [] }, prompt: 'P', fixSent: false } }
    expect(nextSteps(input(rows, { memo, skipped: new Set(['g']) })).steps).toEqual([{ kind: 'fail', reason: 'daily' }])
  })

  it('un fallo de otro trozo sigue cortando', () => {
    const rows = [...allDone(), foodsRow({ status: 'failed', answer: null }), row('g', 'dishes', { status: 'failed', error: 'daily' })]
    expect(nextSteps(input(rows, { memo: withFoods(rows) })).steps).toEqual([{ kind: 'fail', reason: 'daily' }])
  })
})

describe('nextSteps: complemento', () => {
  const MISSING_DISH = { catalog: { foods: FAKE_FOODS, dishes: [] } }
  const allDone = () => [done('o', 'outline'), done('f', 'fixed'), done('w', 'week'), done('d', 'dishes')]
  const complementSpec: ChunkSpec = { kind: 'dishes', week: null, position: 9, dishes: [FAKE_EXTRA_DISH], foods: [], complement: true }
  const withComplement = (rows: ChunkRow[], fixSent: string[] = []) => ({
    ...memoFor(rows, fixSent),
    x: { spec: complementSpec, prompt: 'prompt-x', fixSent: fixSent.includes('x') },
  })
  const complementRow = (patch: Partial<ChunkRow> = {}) =>
    row('x', 'dishes', { status: 'done', answer: JSON.stringify({ platos_nuevos: [{ nombre: FAKE_EXTRA_DISH, ingredientes: [{ alimento: 'Lentejas', papel: 'hidrato_principal', racion_min_g: 50, racion_max_g: 80 }] }] }), ...patch })

  it('sin nada que pedir une directamente', () => {
    expect(nextSteps(input(allDone())).steps[0].kind).toBe('merge')
  })

  it('con platos que faltan pide el complemento con los platos (y los alimentos que falten)', () => {
    const [step] = nextSteps(input(allDone(), MISSING_DISH)).steps
    expect(step.kind).toBe('complementNeeded')
    expect(step.kind === 'complementNeeded' && step.dishes).toEqual([FAKE_EXTRA_DISH])
  })

  it('solo se pide una vez: con la bandera puesta une aunque falte algo', () => {
    const [step] = nextSteps(input(allDone(), { ...MISSING_DISH, complementRequested: true })).steps
    expect(step.kind).toBe('merge')
  })

  it('un complemento hecho se une con su parte', () => {
    const rows = [...allDone(), complementRow()]
    const [step] = nextSteps(input(rows, { ...MISSING_DISH, memo: withComplement(rows), complementRequested: true })).steps
    expect(step.kind === 'merge' && step.parts).toHaveLength(4)
  })

  it('un complemento fallido en el servidor se une sin él (un trozo dishes normal sí tumba)', () => {
    const rows = [...allDone(), complementRow({ status: 'failed', answer: null, error: 'daily' })]
    const [step] = nextSteps(input(rows, { ...MISSING_DISH, memo: withComplement(rows), complementRequested: true })).steps
    expect(step.kind === 'merge' && step.parts).toHaveLength(3)
    const normal = [...allDone(), row('g', 'dishes', { status: 'failed', error: 'daily' })]
    expect(nextSteps(input(normal, { memo: memoFor(normal) })).steps).toEqual([{ kind: 'fail', reason: 'daily' }])
  })

  it('un complemento inválido se corrige una vez y, si sigue mal, se une sin él', () => {
    const rows = [...allDone(), complementRow({ answer: 'no es json' })]
    const first = nextSteps(input(rows, { ...MISSING_DISH, memo: withComplement(rows), complementRequested: true })).steps[0]
    expect(first).toMatchObject({ kind: 'run', chunkId: 'x' })
    const second = nextSteps(input(rows, { ...MISSING_DISH, memo: withComplement(rows, ['x']), complementRequested: true })).steps[0]
    expect(second.kind === 'merge' && second.parts).toHaveLength(3)
  })

  it('un complemento sin memo cuenta como hecho y vacío', () => {
    const rows = [...allDone(), row('x', 'dishes')]
    const plan = nextSteps(input(rows, { ...MISSING_DISH, memo: memoFor(allDone()), skipped: new Set(['x']), complementRequested: true }))
    expect(plan.steps[0].kind).toBe('merge')
    expect(plan).toMatchObject({ done: 5, total: 5 })
  })
})
