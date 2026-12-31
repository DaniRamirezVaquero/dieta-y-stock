import { failure, type Result } from '@/lib/result'
import { SHOPPING_MARGIN_MAX } from '@/lib/shoppingList'
import { supabase } from '@/lib/supabase'
import type { Database } from '@/types/database'

export type HouseholdRole = Database['public']['Enums']['household_role']

export type Membership = {
  householdId: string
  householdName: string
  role: HouseholdRole
  displayName: string
}

export type Member = {
  userId: string
  role: HouseholdRole
  displayName: string
  color: 'p1' | 'p2'
  // #339: si deja que la otra persona de casa vea su «Progreso»; ausente = sí.
  sharesProgress?: boolean
}

// «Progreso», medidas y tendencia de una persona: los suyos siempre; los de otra, si los comparte.
export const canSeeProgress = (member: Member, viewerId: string | null): boolean =>
  member.userId === viewerId || member.sharesProgress !== false

const HOUSEHOLD_NAME_MAX = 60
const MEMBER_NAME_MAX = 40
const INVITE_CODE_LENGTH = 8
const INVITE_CODE_PATTERN = /^[A-Z0-9]{8}$/

function validName(value: string, max: number, what: string): Result<string> {
  const name = value.trim()
  if (name.length === 0) return failure(`Escribe ${what}.`)
  if (name.length > max) return failure(`${what[0].toUpperCase()}${what.slice(1)} admite hasta ${max} caracteres.`)
  return { data: name, error: null }
}

export function normalizeInviteCode(code: string): string {
  return code.replace(/[\s-]/g, '').toUpperCase()
}

export function formatInviteCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`
}

export async function fetchMyMembership(userId: string): Promise<Result<Membership | null>> {
  const { data, error } = await supabase
    .from('household_members')
    .select('household_id, role, display_name, households(name)')
    .eq('user_id', userId)
    .maybeSingle()

  if (error) return failure(error.message)
  if (!data) return { data: null, error: null }

  return {
    data: {
      householdId: data.household_id,
      householdName: data.households?.name ?? '',
      role: data.role,
      displayName: data.display_name,
    },
    error: null,
  }
}

type MemberRow = Pick<Database['public']['Tables']['household_members']['Row'], 'user_id' | 'role' | 'display_name' | 'color'>

const toMember = (row: MemberRow): Member => ({
  userId: row.user_id,
  role: row.role,
  displayName: row.display_name,
  color: row.color === 'p2' ? 'p2' : 'p1',
})

export async function fetchMembers(householdId: string): Promise<Result<Member[]>> {
  const full = await supabase
    .from('household_members')
    .select('user_id, role, display_name, color, shares_progress')
    .eq('household_id', householdId)
    .order('joined_at')
  if (!full.error) return { data: full.data.map((row) => ({ ...toMember(row), sharesProgress: row.shares_progress })), error: null }

  // Sin la migración de #339 (el cliente puede llegar antes): se lee sin la columna y todos comparten.
  const { data, error } = await supabase
    .from('household_members')
    .select('user_id, role, display_name, color')
    .eq('household_id', householdId)
    .order('joined_at')
  if (error) return failure(error.message)
  return { data: data.map(toMember), error: null }
}

// Solo cambia lo de quien la llama: la función usa su sesión.
export async function setProgressSharing(householdId: string, shares: boolean): Promise<Result<boolean>> {
  const { data, error } = await supabase.rpc('set_progress_sharing', { hid: householdId, shares })
  if (error || data === null) return failure('No se ha podido guardar. Inténtalo de nuevo.')
  return { data, error: null }
}

export async function createHousehold(householdName: string, memberName: string): Promise<Result<string>> {
  const house = validName(householdName, HOUSEHOLD_NAME_MAX, 'el nombre de la casa')
  if (house.error) return house
  const member = validName(memberName, MEMBER_NAME_MAX, 'tu nombre')
  if (member.error) return member

  const { data, error } = await supabase.rpc('create_household', {
    household_name: house.data,
    member_name: member.data,
  })
  return error ? failure(error.message) : { data, error: null }
}

export async function joinHousehold(code: string, memberName: string): Promise<Result<string>> {
  const normalized = normalizeInviteCode(code)
  if (!INVITE_CODE_PATTERN.test(normalized)) {
    return failure(`El código tiene ${INVITE_CODE_LENGTH} caracteres.`)
  }
  const member = validName(memberName, MEMBER_NAME_MAX, 'tu nombre')
  if (member.error) return member

  const { data, error } = await supabase.rpc('join_household', {
    code: normalized,
    member_name: member.data,
  })
  return error ? failure(error.message) : { data, error: null }
}

export async function fetchInviteCode(householdId: string): Promise<Result<string | null>> {
  const { data, error } = await supabase.rpc('get_invite_code', { hid: householdId })
  return error ? failure(error.message) : { data, error: null }
}

const SHOPPING_MARGIN_MIN = 0

export async function fetchShoppingMargin(householdId: string): Promise<Result<number>> {
  const { data, error } = await supabase.from('households').select('shopping_margin_pct').eq('id', householdId).maybeSingle()
  if (error || !data) return failure('No se ha podido leer el margen de la compra.')
  return { data: data.shopping_margin_pct, error: null }
}

export async function setShoppingMargin(householdId: string, pct: number): Promise<Result<number>> {
  if (!Number.isInteger(pct) || pct < SHOPPING_MARGIN_MIN || pct > SHOPPING_MARGIN_MAX) {
    return failure(`El margen es un número entero entre ${SHOPPING_MARGIN_MIN} y ${SHOPPING_MARGIN_MAX}.`)
  }
  const { data, error } = await supabase.rpc('set_shopping_margin', { hid: householdId, pct })
  if (error || data === null) return failure('No se ha podido guardar el margen. Inténtalo de nuevo.')
  return { data, error: null }
}

export async function renameHousehold(householdId: string, name: string): Promise<Result<string>> {
  const valid = validName(name, HOUSEHOLD_NAME_MAX, 'el nombre de la casa')
  if (valid.error) return valid

  const { data, error } = await supabase
    .from('households')
    .update({ name: valid.data })
    .eq('id', householdId)
    .select('id')

  if (error) return failure('No se ha podido guardar el nombre. Inténtalo de nuevo.')
  // RLS no lanza error cuando no eres admin: simplemente no actualiza ninguna fila.
  if (data.length === 0) return failure('Solo quien administra la casa puede cambiar esto.')
  return { data: valid.data, error: null }
}
