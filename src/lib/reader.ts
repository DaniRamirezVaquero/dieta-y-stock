import * as z from 'zod'
import { authErrorMessage } from '@/lib/authErrors'
import type { ReaderPhoto, ReaderReport, ReaderRequest } from '@/lib/readerReport'
import { failure, success, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'

// Fase 59: el acceso del nutricionista. Quien invita usa `reader_links` y sus RPC; el lector solo lee por la Edge
// Function `reader`, que comprueba su vínculo en cada petición.

const SAVE_FAILED = 'No se ha podido guardar. Inténtalo de nuevo.'

// ---- Quien invita (Perfil) ----

export type MyReader =
  | { kind: 'none' }
  | { kind: 'pending'; token: string; expiresAt: string; expired: boolean }
  | { kind: 'active'; linkId: string; name: string; email: string; since: string }

export async function fetchMyReader(userId: string, now: Date = new Date()): Promise<Result<MyReader>> {
  const { data, error } = await supabase
    .from('reader_links')
    .select('id, token, expires_at, reader_name, reader_email, accepted_at')
    .eq('user_id', userId)
    .is('revoked_at', null)
    .maybeSingle()
  if (error) return failure('No se ha podido cargar el acceso del nutricionista.')
  if (!data) return success({ kind: 'none' })
  if (data.accepted_at !== null) {
    return success({ kind: 'active', linkId: data.id, name: data.reader_name ?? '', email: data.reader_email ?? '', since: data.accepted_at })
  }
  return success({ kind: 'pending', token: data.token, expiresAt: data.expires_at, expired: new Date(data.expires_at) <= now })
}

const done = ({ error }: { error: unknown }): Result<null> => (error ? failure(SAVE_FAILED) : success(null))

// Anula el enlace que hubiera sin usar y crea otro.
export const createReaderInvite = async (): Promise<Result<null>> => done(await supabase.rpc('create_reader_invite'))
export const cancelReaderInvite = async (): Promise<Result<null>> => done(await supabase.rpc('cancel_reader_invite'))
export const revokeReader = async (linkId: string): Promise<Result<null>> => done(await supabase.rpc('revoke_reader', { link_id: linkId }))
export const restoreReader = async (linkId: string): Promise<Result<null>> => done(await supabase.rpc('restore_reader', { link_id: linkId }))

// ---- El enlace ----

const inviteSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('open'), person: z.string() }),
  z.object({ status: z.literal('used') }),
  // Caducado, anulado o que no existe: a quien lo abre le da igual cuál.
  z.object({ status: z.literal('invalid') }),
])
export type ReaderInvite = z.infer<typeof inviteSchema>

export async function fetchReaderInvite(token: string): Promise<Result<ReaderInvite>> {
  const { data, error } = await supabase.rpc('reader_invite_status', { invite_token: token })
  const parsed = inviteSchema.safeParse(data)
  if (error || !parsed.success) return failure('No hemos podido abrir la invitación. Revisa la conexión e inténtalo de nuevo.')
  return success(parsed.data)
}

// Crea la cuenta del lector y entra con ella. No usa `signUp`: el registro público está cerrado en producción, y la función
// `reader-signup` solo crea cuentas con una invitación abierta.
export async function createReaderAccount(token: string, email: string, password: string): Promise<Result<null>> {
  const address = email.trim()
  const { error } = await supabase.functions.invoke('reader-signup', { body: { token, email: address, password } })
  if (error) {
    const response = (error as { context?: unknown }).context
    const body: unknown = response instanceof Response ? await response.json().catch(() => null) : null
    return failure(authErrorMessage({ code: (body as { error?: string } | null)?.error }))
  }
  const signedIn = await supabase.auth.signInWithPassword({ email: address, password })
  return signedIn.error ? failure(authErrorMessage(signedIn.error)) : success(null)
}

export const READER_NAME_MAX = 40

export async function acceptReaderInvite(token: string, name: string): Promise<Result<null>> {
  const trimmed = name.trim()
  if (trimmed.length === 0) return failure('Escribe tu nombre.', 'name')
  if (trimmed.length > READER_NAME_MAX) return failure(`Tu nombre admite hasta ${READER_NAME_MAX} caracteres.`, 'name')
  const { error } = await supabase.rpc('accept_reader_invite', { invite_token: token, name: trimmed })
  return error ? failure(authErrorMessage(error)) : success(null)
}

// ---- El lector ----

export type ReaderAccess = { linkId: string; personName: string; active: boolean }

// A quién puede ver quien ha entrado; null si no es lector de nadie. `active` false: se lo han quitado.
export async function fetchMyReaderAccess(): Promise<Result<ReaderAccess | null>> {
  const { data, error } = await supabase.rpc('my_reader_access')
  if (error) return failure(error.message)
  const first = data[0]
  return success(first ? { linkId: first.link_id, personName: first.person_name, active: first.active } : null)
}

export const READER_NO_ACCESS = 'no_access'
export const READER_LOAD_FAILED = 'No hemos podido cargar los datos. Revisa la conexión e inténtalo de nuevo.'

async function askReader<T>(body: ReaderRequest): Promise<Result<T>> {
  const { data, error } = await supabase.functions.invoke(FUNCTION_NAME, { body })
  if (error) {
    // 403: le han quitado el acceso mientras miraba.
    const status = (error as { context?: { status?: number } }).context?.status
    return failure(status === 403 ? READER_NO_ACCESS : READER_LOAD_FAILED)
  }
  return success(data as T)
}
const FUNCTION_NAME = 'reader'

export const fetchReaderReport = (linkId: string, dietId: string | null = null): Promise<Result<ReaderReport>> =>
  askReader({ view: 'report', linkId, ...(dietId ? { dietId } : {}) })

// Las direcciones de las fotos caducan a los 2 minutos: se piden al abrir «Fotos» y se descargan en el momento.
export async function fetchReaderPhotos(linkId: string): Promise<Result<ReaderPhoto[]>> {
  const { data, error } = await askReader<{ photos: ReaderPhoto[] }>({ view: 'photos', linkId })
  return error ? { data: null, error } : success(data.photos)
}
