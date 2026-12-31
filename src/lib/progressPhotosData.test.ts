import { beforeEach, describe, expect, it, vi } from 'vitest'
import { savePhoto } from './progressPhotosData'

const mocks = vi.hoisted(() => ({
  upload: vi.fn(),
  remove: vi.fn(),
  existing: vi.fn(),
  update: vi.fn(),
  insert: vi.fn(),
}))

vi.mock('@/lib/supabase', () => {
  const found = { eq: () => found, then: (resolve: (value: unknown) => unknown) => Promise.resolve(mocks.existing()).then(resolve) }
  return {
    supabase: {
      storage: { from: () => ({ upload: mocks.upload, remove: mocks.remove }) },
      from: () => ({
        select: () => found,
        update: (values: unknown) => ({ eq: () => ({ select: () => mocks.update(values) }) }),
        insert: (values: unknown) => ({ select: () => mocks.insert(values) }),
      }),
    },
  }
})

const row = (measurementId: string | null) => ({ id: 'p1', user_id: 'u1', taken_on: '2026-12-01', pose: 'front', storage_path: 'h1/u1/2026-12-01/front.jpg', measurement_id: measurementId })
const save = (measurementId: string | null) => savePhoto('h1', 'u1', '2026-12-01', 'front', new Blob(['x']), measurementId)

describe('savePhoto', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.upload.mockResolvedValue({ error: null })
    mocks.existing.mockReturnValue({ data: [row('m1')], error: null })
  })

  it('sustituir sin indicar medidas conserva el vínculo que ya tenía', async () => {
    const result = await save(null)

    expect(result.data?.measurementId).toBe('m1')
    expect(mocks.update).not.toHaveBeenCalled()
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it('sustituir con unas medidas la vincula a ellas', async () => {
    mocks.update.mockResolvedValue({ data: [row('m2')], error: null })

    const result = await save('m2')

    expect(mocks.update).toHaveBeenCalledWith({ measurement_id: 'm2' })
    expect(result.data?.measurementId).toBe('m2')
  })

  it('si falla al revincular una sustitución no borra el fichero', async () => {
    mocks.update.mockResolvedValue({ data: null, error: { message: 'x' } })

    expect((await save('m2')).error).not.toBeNull()
    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('si no se puede saber si ya había foto, ni inserta ni borra', async () => {
    mocks.existing.mockReturnValue({ data: null, error: { message: 'x' } })

    expect((await save(null)).error).not.toBeNull()
    expect(mocks.insert).not.toHaveBeenCalled()
    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('una foto nueva que no se puede guardar no queda huérfana', async () => {
    mocks.existing.mockReturnValue({ data: [], error: null })
    mocks.insert.mockResolvedValue({ data: null, error: { message: 'x' } })

    expect((await save(null)).error).not.toBeNull()
    expect(mocks.remove).toHaveBeenCalledWith(['h1/u1/2026-12-01/front.jpg'])
  })
})
