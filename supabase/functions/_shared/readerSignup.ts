// Alta del nutricionista desde su enlace (fase 59). El registro público está cerrado en producción a propósito: solo se
// crea una cuenta si trae una invitación sin usar. La lógica va aquí, sin Deno, para poder probarla.
export type SignupDeps = {
  // `reader_invite_status`: open, used o invalid; null si no se ha podido consultar.
  inviteStatus: (token: string) => Promise<string | null>
  // Código de error de Auth, o null si la cuenta se ha creado.
  createUser: (email: string, password: string) => Promise<string | null>
}

export type SignupReply = { status: number; body: { error?: string } }

const PASSWORD_MIN = 6
// Límite de bcrypt, el que usa Auth.
const PASSWORD_MAX = 72
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const refuse = (status: number, error: string): SignupReply => ({ status, body: { error } })

export async function signUpReader(input: unknown, deps: SignupDeps): Promise<SignupReply> {
  const { token, email, password } = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  if (typeof token !== 'string' || typeof email !== 'string' || typeof password !== 'string') return refuse(400, 'bad_request')
  const address = email.trim().toLowerCase()
  if (address.length > 254 || !EMAIL.test(address)) return refuse(400, 'email_address_invalid')
  if (password.length < PASSWORD_MIN) return refuse(400, 'weak_password')
  if (new TextEncoder().encode(password).length > PASSWORD_MAX) return refuse(400, 'password_too_long')

  // Antes de crear nada: sin invitación abierta tampoco se dice si el email ya tiene cuenta.
  const status = await deps.inviteStatus(token)
  if (status === null) return refuse(500, 'load_failed')
  if (status !== 'open') return refuse(403, status === 'used' ? 'invite_used' : 'invite_invalid')

  const failure = await deps.createUser(address, password)
  if (failure === null) return { status: 200, body: {} }
  if (failure === 'email_exists' || failure === 'user_already_exists') return refuse(409, 'user_already_exists')
  if (failure === 'weak_password' || failure === 'email_address_invalid') return refuse(400, failure)
  return refuse(500, 'create_failed')
}
