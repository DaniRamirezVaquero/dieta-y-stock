import { beforeEach, describe, expect, it, vi } from 'vitest'
import fixture from '@/test/fixtures/dieta-ejemplo.json'
import { leaveDietDraft } from './tools/dietDraft'
import { assertWritable } from './writeClient'

const rpc = vi.fn()
vi.mock('./writeClient', async (original) => ({
  ...(await original<object>()),
  writeRpc: (...args: unknown[]) => rpc(...args),
}))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const OWNER = { userId: 'u1', householdId: 'h1' }
beforeEach(() => {
  rpc.mockReset()
  rpc.mockResolvedValue({ data: null, error: null })
})

describe('importar_dieta', () => {
  it('deja la dieta válida como borrador de la casa, sin guardarla', async () => {
    const json = JSON.stringify(fixture)
    expect(await leaveDietDraft(OWNER, json)).toMatchObject({ hecho: true, detalle: { semanas: expect.any(Number) } })
    expect(rpc).toHaveBeenCalledWith('mcp_save_diet_draft', { person: 'u1', hid: 'h1', txt: json })
  })

  it('un JSON que no pasa el esquema devuelve los errores y no toca nada', async () => {
    const out = await leaveDietDraft(OWNER, JSON.stringify({ version: 1, semanas: 2, comidas: [{ comida: 'cena' }] }))
    expect(out).toMatchObject({ hecho: false, errores: expect.arrayContaining([expect.any(String)]) })
    expect(rpc).not.toHaveBeenCalled()
    expect(await leaveDietDraft(OWNER, 'esto no es json')).toMatchObject({ hecho: false })
  })

  it('un fallo de la base no enseña el motivo interno', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'relation secreta' } })
    expect(JSON.stringify(await leaveDietDraft(OWNER, JSON.stringify(fixture)))).not.toContain('secreta')
  })

  it('la RPC del borrador está entre las que el cliente de escritura deja pasar', () => {
    expect(() => assertWritable('POST', 'https://x.supabase.co/rest/v1/rpc/mcp_save_diet_draft')).not.toThrow()
  })
})
