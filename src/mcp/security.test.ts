import { createClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { isValidToken, tokenFrom } from './auth'
import { madridNow } from './clock'
import { assertReadOnly, readOnlyFetch } from './readOnlyFetch'
import { assertWritable } from './writeClient'

const TOKEN = 'a'.repeat(43)

describe('token', () => {
  it('lo lee de Authorization: Bearer y de x-api-key', () => {
    expect(tokenFrom(new Headers({ authorization: `Bearer ${TOKEN}` }))).toBe(TOKEN)
    expect(tokenFrom(new Headers({ authorization: `bearer ${TOKEN}` }))).toBe(TOKEN)
    expect(tokenFrom(new Headers({ 'x-api-key': TOKEN }))).toBe(TOKEN)
  })

  it('no acepta otros esquemas ni la falta de cabecera', () => {
    expect(tokenFrom(new Headers({ authorization: `Basic ${TOKEN}` }))).toBeNull()
    expect(tokenFrom(new Headers())).toBeNull()
  })

  it('solo vale el token exacto', async () => {
    expect(await isValidToken(TOKEN, TOKEN)).toBe(true)
    expect(await isValidToken(`${TOKEN}a`, TOKEN)).toBe(false)
    expect(await isValidToken(TOKEN.slice(1), TOKEN)).toBe(false)
    expect(await isValidToken(null, TOKEN)).toBe(false)
  })

  it('un secreto vacío o corto no deja pasar a nadie', async () => {
    expect(await isValidToken('', '')).toBe(false)
    expect(await isValidToken('corto', 'corto')).toBe(false)
  })
})

describe('readOnlyFetch', () => {
  const setup = () => {
    const base = vi.fn(async () => new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } }))
    const client = createClient('https://x.supabase.co', 'clave', {
      auth: { persistSession: false, autoRefreshToken: false },
      db: { retry: false },
      global: { fetch: readOnlyFetch(base as unknown as typeof fetch) },
    })
    return { base, client }
  }

  it('deja leer las tablas de la lista', async () => {
    const { base, client } = setup()
    expect((await client.from('foods').select('id').eq('household_id', 'h')).error).toBeNull()
    expect(base).toHaveBeenCalledOnce()
  })

  it('de households solo deja leer el margen de la compra, nunca el código de invitación', async () => {
    const { base, client } = setup()
    expect((await client.from('households').select('shopping_margin_pct').eq('id', 'h')).error).toBeNull()
    expect((await client.from('households').select('*').eq('id', 'h')).error).not.toBeNull()
    expect((await client.from('households').select('shopping_margin_pct, invite_code').eq('id', 'h')).error).not.toBeNull()
    expect(base).toHaveBeenCalledOnce()
  })

  it('de las RPC solo deja leer por GET las cantidades aligeradas', () => {
    const url = 'https://x.supabase.co/rest/v1/rpc/lightened_meals?hid=h'
    expect(() => assertReadOnly('GET', url)).not.toThrow()
    expect(() => assertReadOnly('POST', url)).toThrow()
    const mercadona = 'https://x.supabase.co/rest/v1/rpc/search_mercadona_products?q=toallitas&lim=5&scope=household'
    expect(() => assertReadOnly('GET', mercadona)).not.toThrow()
    expect(() => assertReadOnly('POST', mercadona)).toThrow()
    expect(() => assertReadOnly('GET', 'https://x.supabase.co/rest/v1/mercadona_products?select=id')).not.toThrow()
  })

  it('no deja pasar ninguna escritura, RPC ni tabla ajena a la lista', async () => {
    const { base, client } = setup()
    const attempts = [
      () => client.from('foods').insert({ id: '1' }),
      () => client.from('foods').update({ id: '1' }).eq('id', '1'),
      () => client.from('foods').upsert({ id: '1' }),
      () => client.from('foods').delete().eq('id', '1'),
      () => client.rpc('confirm_meal', {}),
      () => client.rpc('confirm_meal', {}, { get: true }),
      () => client.from('push_subscriptions').select('*'),
      () => client.from('households').select('invite_code'),
      () => client.storage.from('x').list(),
      () => client.auth.admin.listUsers(),
    ]
    for (const attempt of attempts) {
      const failed = await Promise.resolve(attempt()).then(
        (result) => (result as { error: unknown }).error !== null,
        () => true,
      )
      expect(failed).toBe(true)
    }
    expect(base).not.toHaveBeenCalled()
  })
})

describe('writeClient', () => {
  it('solo deja POST a las RPC de escritura del MCP', () => {
    const rpc = (name: string) => `https://x.supabase.co/rest/v1/rpc/${name}`
    for (const name of ['mcp_buy', 'mcp_unbuy', 'mcp_add_shopping_extra', 'mcp_save_diet_draft', 'mcp_add_extra_meal', 'mcp_confirm_meal', 'mcp_replace_meal', 'mcp_set_plan_choice', 'mcp_add_stock', 'mcp_remove_stock', 'mcp_move_stock', 'mcp_create_food', 'mcp_create_dish', 'mcp_create_own_option', 'mcp_assign_own_option', 'mcp_set_away', 'mcp_away_rule', 'mcp_batch', 'mcp_set_diet_week', 'mcp_save_week', 'mcp_same_for_all', 'mcp_set_exclusion']) expect(() => assertWritable('POST', rpc(name))).not.toThrow()
    expect(() => assertWritable('POST', rpc('add_stock'))).toThrow()
    expect(() => assertWritable('POST', rpc('save_extra_meal'))).toThrow()
    expect(() => assertWritable('POST', rpc('save_food'))).toThrow()
    expect(() => assertWritable('POST', rpc('save_dish'))).toThrow()
    expect(() => assertWritable('POST', rpc('create_own_option'))).toThrow()
    expect(() => assertWritable('POST', rpc('confirm_meal'))).toThrow()
    expect(() => assertWritable('POST', rpc('replace_meal_confirmation'))).toThrow()
    expect(() => assertWritable('POST', 'https://x.supabase.co/rest/v1/foods')).toThrow()
    expect(() => assertWritable('GET', rpc('mcp_buy'))).toThrow()
    expect(() => assertWritable('DELETE', 'https://x.supabase.co/rest/v1/stock_items')).toThrow()
  })
})

describe('madridNow', () => {
  it('da la hora de Madrid como hora local, en invierno y en verano', () => {
    const winter = madridNow(new Date('2026-12-12T23:30:00Z'))
    expect([winter.getFullYear(), winter.getMonth(), winter.getDate(), winter.getHours(), winter.getMinutes()]).toEqual([2026, 11, 13, 0, 30])
    expect(madridNow(new Date('2026-07-01T10:00:00Z')).getHours()).toBe(12)
  })
})
