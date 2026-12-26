import { describe, expect, it } from 'vitest'
import { authErrorMessage } from './authErrors'

describe('authErrorMessage', () => {
  it.each([
    [{ code: 'invalid_credentials' }, 'El email o la contraseña no coinciden.'],
    [{ message: 'Invalid login credentials' }, 'El email o la contraseña no coinciden.'],
    [{ code: 'user_already_exists' }, 'Ya hay una cuenta con ese email. Entra con tu contraseña.'],
    [{ code: 'weak_password' }, 'La contraseña necesita al menos 6 caracteres.'],
    [{ message: 'invalid_code' }, 'Ese código no existe. Revísalo con quien administra la casa.'],
    [{ message: 'household_full' }, 'Esta casa ya tiene dos personas.'],
    [{ message: 'already_member' }, 'Ya perteneces a una casa.'],
    [{ code: 'over_email_send_rate_limit' }, 'Se han pedido demasiados correos seguidos. Espera un poco y vuelve a intentarlo.'],
    [{ code: 'same_password' }, 'La contraseña nueva tiene que ser distinta de la anterior.'],
  ])('traduce %j', (error, expected) => {
    expect(authErrorMessage(error)).toBe(expected)
  })

  it('usa un mensaje genérico con errores desconocidos', () => {
    expect(authErrorMessage({ message: 'fetch failed' })).toBe(
      'Algo ha fallado. Inténtalo de nuevo en un momento.',
    )
  })

  it('usa un mensaje genérico si no hay error', () => {
    expect(authErrorMessage(null)).toBe('Algo ha fallado. Inténtalo de nuevo en un momento.')
  })
})
