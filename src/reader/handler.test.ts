import { beforeEach, describe, expect, it, vi } from 'vitest'
import { handler } from './handler'
import { assertReaderAccess } from './readerFetch'

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  links: vi.fn(),
  filters: [] as Array<[string, unknown]>,
  loadReport: vi.fn(),
  loadPhotos: vi.fn(),
}))

vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    const query = {
      select: () => query,
      eq: (column: string, value: unknown) => (mocks.filters.push([column, value]), query),
      is: (column: string, value: unknown) => (mocks.filters.push([column, value]), query),
      order: () => query,
      limit: () => query,
      maybeSingle: () => Promise.resolve({ data: { display_name: 'Usuario 1' }, error: null }),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(mocks.links(table)).then(resolve),
    }
    return query
  }
  return { supabase: { auth: { getUser: mocks.getUser }, from } }
})
vi.mock('./load', () => ({ loadReport: mocks.loadReport, loadPhotos: mocks.loadPhotos }))

const LINK = '00000000-0000-4000-8000-000000000071'
const ask = (body: unknown, headers: Record<string, string> = { Authorization: 'Bearer jwt' }) =>
  handler(new Request('https://demo.test/reader', { method: 'POST', headers, body: JSON.stringify(body) }))

beforeEach(() => {
  mocks.filters.length = 0
  mocks.getUser.mockReset().mockResolvedValue({ data: { user: { id: 'lector' } }, error: null })
  mocks.links.mockReset().mockReturnValue({ data: [{ id: LINK, household_id: 'h', user_id: 'u' }], error: null })
  mocks.loadReport.mockReset().mockResolvedValue({ v: 1 })
  mocks.loadPhotos.mockReset().mockResolvedValue([])
})

describe('handler', () => {
  it('sin sesión válida no lee nada', async () => {
    expect((await ask({ view: 'report' }, {})).status).toBe(401)
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: { message: 'x' } })
    expect((await ask({ view: 'report' })).status).toBe(401)
    expect(mocks.links).not.toHaveBeenCalled()
  })

  it('sin vínculo activo (nunca invitado o ya retirado) responde 403', async () => {
    mocks.links.mockReturnValue({ data: [], error: null })
    expect((await ask({ view: 'report' })).status).toBe(403)
    expect(mocks.filters).toEqual([['reader_user_id', 'lector'], ['revoked_at', null]])
    expect(mocks.loadReport).not.toHaveBeenCalled()
  })

  it('da el informe de quien le invitó y pide que no se guarde', async () => {
    const response = await ask({ view: 'report', linkId: LINK })
    expect(await response.json()).toEqual({ v: 1 })
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(mocks.loadReport.mock.calls[0][0]).toEqual({ id: LINK, householdId: 'h', userId: 'u', name: 'Usuario 1' })
    // El vínculo pedido se busca siempre entre los suyos.
    expect(mocks.filters).toContainEqual(['reader_user_id', 'lector'])
  })

  it('pasa la dieta elegida; sin ella, el periodo por defecto', async () => {
    await ask({ view: 'report', linkId: LINK, dietId: LINK })
    expect(mocks.loadReport.mock.calls[0][2]).toBe(LINK)
    await ask({ view: 'report', linkId: LINK })
    expect(mocks.loadReport.mock.calls[1][2]).toBeNull()
    expect((await ask({ view: 'report', dietId: 'otra' })).status).toBe(400)
  })

  it('las fotos van aparte y un fallo no cuenta el motivo', async () => {
    expect(await (await ask({ view: 'photos' })).json()).toEqual({ photos: [] })
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.loadReport.mockRejectedValue(new Error('detalle interno'))
    const response = await ask({ view: 'report' })
    expect(response.status).toBe(500)
    expect(await response.text()).not.toContain('interno')
    log.mockRestore()
  })

  it('rechaza otros métodos y cuerpos', async () => {
    expect((await handler(new Request('https://demo.test/reader', { method: 'OPTIONS' }))).status).toBe(204)
    expect((await handler(new Request('https://demo.test/reader'))).status).toBe(405)
    expect((await ask({ view: 'stock' })).status).toBe(400)
  })
})

describe('assertReaderAccess', () => {
  const url = (path: string) => `https://demo.test${path}`
  it('solo deja leer lo necesario y firmar fotos', () => {
    for (const path of ['/rest/v1/reader_links', '/rest/v1/progress_photos', '/rest/v1/progress_reviews', '/rest/v1/meal_confirmations', '/auth/v1/user']) {
      expect(() => assertReaderAccess('GET', url(path))).not.toThrow()
    }
    expect(() => assertReaderAccess('POST', url('/storage/v1/object/sign/progress-photos'))).not.toThrow()
  })
  it('no deja escribir ni salirse de ahí', () => {
    const refused: Array<[string, string]> = [
      ['POST', '/rest/v1/reader_links'],
      ['PATCH', '/rest/v1/body_measurements'],
      ['DELETE', '/rest/v1/progress_photos'],
      ['POST', '/rest/v1/progress_reviews'],
      ['GET', '/auth/v1/admin/users'],
      ['PUT', '/auth/v1/user'],
      ['POST', '/storage/v1/object/progress-photos/x.jpg'],
      ['POST', '/storage/v1/object/sign/otro'],
      ['GET', '/rest/v1/push_subscriptions'],
      ['GET', '/rest/v1/households?select=invite_code'],
    ]
    for (const [method, path] of refused) expect(() => assertReaderAccess(method, url(path)), `${method} ${path}`).toThrow()
  })
})
