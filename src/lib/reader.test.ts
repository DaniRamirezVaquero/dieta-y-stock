import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createReaderAccount } from './reader'

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), signIn: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { functions: { invoke: mocks.invoke }, auth: { signInWithPassword: mocks.signIn } } }))

const create = () => createReaderAccount('abc', ' nutricionista@demo.test ', 'secreto-123')

beforeEach(() => {
  mocks.invoke.mockReset().mockResolvedValue({ data: {}, error: null })
  mocks.signIn.mockReset().mockResolvedValue({ error: null })
})

describe('createReaderAccount', () => {
  it('crea la cuenta con la invitación y entra con ella', async () => {
    expect((await create()).error).toBeNull()
    expect(mocks.invoke).toHaveBeenCalledWith('reader-signup', { body: { token: 'abc', email: 'nutricionista@demo.test', password: 'secreto-123' } })
    expect(mocks.signIn).toHaveBeenCalledWith({ email: 'nutricionista@demo.test', password: 'secreto-123' })
  })

  it.each([
    ['user_already_exists', 'Ya hay una cuenta con ese email. Entra con tu contraseña.'],
    ['invite_used', 'Este enlace ya se ha usado. Pide a quien te lo mandó que cree otro.'],
    ['create_failed', 'Algo ha fallado. Inténtalo de nuevo en un momento.'],
  ])('explica el fallo %s y no intenta entrar', async (code, message) => {
    mocks.invoke.mockResolvedValue({ data: null, error: { context: new Response(JSON.stringify({ error: code }), { status: 400 }) } })
    expect((await create()).error?.message).toBe(message)
    expect(mocks.signIn).not.toHaveBeenCalled()
  })

  it('sin conexión no se rompe', async () => {
    mocks.invoke.mockResolvedValue({ data: null, error: { context: new TypeError('fetch') } })
    expect((await create()).error?.message).toContain('Algo ha fallado')
  })
})
