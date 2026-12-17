import { describe, expect, it } from 'vitest'
import { CORS_HEADERS, jsonReply, preflightResponse } from './cors'

describe('cors', () => {
  it('responde al preflight con 204 y las cabeceras que pide supabase-js', () => {
    const res = preflightResponse()
    expect(res.status).toBe(204)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*')
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('authorization')
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('content-type')
    expect(res.headers.get('Access-Control-Allow-Methods')).toContain('POST')
  })

  it('las respuestas JSON, también las de error, llevan CORS', async () => {
    const res = jsonReply(404, { error: 'ean_not_found' })
    expect(res.status).toBe(404)
    for (const [name, value] of Object.entries(CORS_HEADERS)) expect(res.headers.get(name)).toBe(value)
    expect(res.headers.get('Content-Type')).toBe('application/json')
    expect(await res.json()).toEqual({ error: 'ean_not_found' })
  })
})
