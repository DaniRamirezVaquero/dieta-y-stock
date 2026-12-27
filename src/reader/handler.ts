import * as z from 'zod'
import { supabase } from '@/lib/supabase'
import { CORS_HEADERS, jsonReply, preflightResponse } from '../../supabase/functions/_shared/cors.ts'
import { madridNow } from '../mcp/clock'
import { loadPhotos, loadReport, type ReaderLink } from './load'

const requestSchema = z.object({ view: z.enum(['report', 'photos']), linkId: z.uuid().optional(), dietId: z.uuid().optional() })
const BEARER = /^Bearer +(\S+)$/i

async function callerId(request: Request): Promise<string | null> {
  const token = BEARER.exec(request.headers.get('authorization')?.trim() ?? '')?.[1]
  if (!token) return null
  // Lo pregunta a Auth (no basta con leer el JWT): una sesión cerrada o un usuario borrado ya no valen.
  const { data, error } = await supabase.auth.getUser(token)
  return error ? null : data.user.id
}

// El vínculo se lee en cada petición: quitar el acceso corta la siguiente.
async function linkOf(readerId: string, linkId?: string): Promise<ReaderLink | null> {
  let query = supabase
    .from('reader_links')
    .select('id, household_id, user_id')
    .eq('reader_user_id', readerId)
    .is('revoked_at', null)
    .order('accepted_at', { ascending: false })
    .limit(1)
  if (linkId) query = query.eq('id', linkId)
  const { data, error } = await query
  if (error) throw new Error(error.message)
  const row = data[0]
  if (!row) return null
  const member = await supabase.from('household_members').select('display_name, color').eq('household_id', row.household_id).eq('user_id', row.user_id).maybeSingle()
  if (member.error) throw new Error(member.error.message)
  return member.data ? { id: row.id, householdId: row.household_id, userId: row.user_id, name: member.data.display_name, color: member.data.color === 'p2' ? 'p2' : undefined } : null
}

const refuse = (status: number, error: string) => jsonReply(status, { error })

export async function handler(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return preflightResponse()
  if (request.method !== 'POST') return refuse(405, 'method_not_allowed')
  const body = requestSchema.safeParse(await request.json().catch(() => null))
  if (!body.success) return refuse(400, 'bad_request')
  try {
    const readerId = await callerId(request)
    if (readerId === null) return refuse(401, 'not_authenticated')
    const link = await linkOf(readerId, body.data.linkId)
    if (!link) return refuse(403, 'no_access')
    const payload = body.data.view === 'photos' ? { photos: await loadPhotos(link) } : await loadReport(link, madridNow(), body.data.dietId ?? null)
    return new Response(JSON.stringify(payload), {
      // Datos de salud: que nadie los guarde por el camino.
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    // Sin datos en el registro: solo el motivo.
    console.error('reader', { step: body.data.view, reason: (error as Error).message })
    return refuse(500, 'load_failed')
  }
}
