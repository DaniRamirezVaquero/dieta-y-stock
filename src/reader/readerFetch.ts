import { assertReadOnly } from '../mcp/readOnlyFetch'

// La función del lector usa la clave service_role (la RLS no la frena): esta es la lista cerrada de lo que puede pedir.
// Lo mismo que el MCP de solo lectura y, además, el vínculo del lector, las fotos, las revisiones «Cómo ha ido» y comprobar quién llama.
const READER_TABLES = /^\/rest\/v1\/(reader_links|progress_photos|progress_reviews)$/
const SIGN_PHOTOS = '/storage/v1/object/sign/progress-photos'
const WHO_AM_I = '/auth/v1/user'

export function assertReaderAccess(method: string, url: string): void {
  const { pathname } = new URL(url)
  const verb = method.toUpperCase()
  if (verb === 'GET' && (READER_TABLES.test(pathname) || pathname === WHO_AM_I)) return
  if (verb === 'POST' && pathname === SIGN_PHOTOS) return
  assertReadOnly(verb, url)
}

export function readerFetch(base: typeof fetch): typeof fetch {
  return async (input, init) => {
    const request = input instanceof Request ? input : null
    assertReaderAccess(init?.method ?? request?.method ?? 'GET', request?.url ?? String(input))
    return base(input, init)
  }
}
