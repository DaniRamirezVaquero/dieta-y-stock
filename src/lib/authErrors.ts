type ErrorLike = { message?: string; code?: string } | null

const GENERIC_MESSAGE = 'Algo ha fallado. Inténtalo de nuevo en un momento.'

// Cada entrada se busca en el código de Auth y en el texto de la excepción de las RPC.
const KNOWN_ERRORS: ReadonlyArray<readonly [string, string]> = [
  ['invalid_credentials', 'El email o la contraseña no coinciden.'],
  ['Invalid login credentials', 'El email o la contraseña no coinciden.'],
  ['user_already_exists', 'Ya hay una cuenta con ese email. Entra con tu contraseña.'],
  ['weak_password', 'La contraseña necesita al menos 6 caracteres.'],
  ['same_password', 'La contraseña nueva tiene que ser distinta de la anterior.'],
  ['over_email_send_rate_limit', 'Se han pedido demasiados correos seguidos. Espera un poco y vuelve a intentarlo.'],
  ['password_too_long', 'La contraseña es demasiado larga.'],
  ['email_address_invalid', 'Ese email no es válido.'],
  ['invalid_code', 'Ese código no existe. Revísalo con quien administra la casa.'],
  ['household_full', 'Esta casa ya tiene dos personas.'],
  ['already_member', 'Ya perteneces a una casa.'],
  ['invite_used', 'Este enlace ya se ha usado. Pide a quien te lo mandó que cree otro.'],
  ['invite_invalid', 'Este enlace ya no vale. Pide a quien te lo mandó que cree otro.'],
  ['last_admin', 'La casa necesita a alguien que la administre.'],
]

export function authErrorMessage(error: ErrorLike): string {
  if (!error) return GENERIC_MESSAGE

  const known = KNOWN_ERRORS.find(
    ([key]) => error.code === key || error.message?.includes(key),
  )
  return known ? known[1] : GENERIC_MESSAGE
}
