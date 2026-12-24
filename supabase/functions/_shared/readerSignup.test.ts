import { beforeEach, describe, expect, it, vi } from 'vitest'
import { signUpReader } from './readerSignup'

const deps = { inviteStatus: vi.fn(), createUser: vi.fn() }
const input = { token: 'abc', email: ' Nutricionista@Demo.test ', password: 'secreto-123' }

beforeEach(() => {
  deps.inviteStatus.mockReset().mockResolvedValue('open')
  deps.createUser.mockReset().mockResolvedValue(null)
})

describe('signUpReader', () => {
  it('con una invitación abierta crea la cuenta', async () => {
    expect(await signUpReader(input, deps)).toEqual({ status: 200, body: {} })
    expect(deps.inviteStatus).toHaveBeenCalledWith('abc')
    expect(deps.createUser).toHaveBeenCalledWith('nutricionista@demo.test', 'secreto-123')
  })

  it.each([
    ['used', 403, 'invite_used'],
    ['invalid', 403, 'invite_invalid'],
    ['undefined', 403, 'invite_invalid'],
    [null, 500, 'load_failed'],
  ])('con la invitación en %s no crea nada', async (status, code, error) => {
    deps.inviteStatus.mockResolvedValue(status)
    expect(await signUpReader(input, deps)).toEqual({ status: code, body: { error } })
    expect(deps.createUser).not.toHaveBeenCalled()
  })

  it.each([
    [null, 'bad_request'],
    [{ ...input, token: 1 }, 'bad_request'],
    [{ ...input, email: 'sin-arroba' }, 'email_address_invalid'],
    [{ ...input, password: '12345' }, 'weak_password'],
    [{ ...input, password: 'ñ'.repeat(37) }, 'password_too_long'],
  ])('rechaza una petición mal hecha (%#)', async (body, error) => {
    expect(await signUpReader(body, deps)).toEqual({ status: 400, body: { error } })
    expect(deps.inviteStatus).not.toHaveBeenCalled()
  })

  it.each([
    ['email_exists', 409, 'user_already_exists'],
    ['weak_password', 400, 'weak_password'],
    ['otro', 500, 'create_failed'],
  ])('traduce el fallo de Auth %s', async (failure, status, error) => {
    deps.createUser.mockResolvedValue(failure)
    expect(await signUpReader(input, deps)).toEqual({ status, body: { error } })
  })
})
