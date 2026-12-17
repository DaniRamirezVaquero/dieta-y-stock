// CORS para las Edge Functions que llama el navegador con supabase.functions.invoke (cabeceras authorization y
// content-type: el navegador manda antes una petición OPTIONS que debe responderse 204 con estas cabeceras).
export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export const preflightResponse = () => new Response(null, { status: 204, headers: CORS_HEADERS })

export const jsonReply = (status: number, body: Record<string, unknown> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } })
