import { afterEach, describe, expect, it, vi } from 'vitest'
import { COMPRESS_ERROR, compressImage } from '@/lib/imageCompress'

afterEach(() => vi.unstubAllGlobals())

describe('compressImage', () => {
  it('reduce a 1280 px y devuelve un JPEG de calidad 0,8', async () => {
    const close = vi.fn()
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 4000, height: 3000, close }))
    const drawImage = vi.fn()
    const toBlob = vi.fn((callback: (blob: Blob | null) => void, type?: string, quality?: number) => {
      callback(new Blob([`${type}:${quality}`], { type }))
    })
    const canvas = { width: 0, height: 0, getContext: () => ({ drawImage }), toBlob }
    vi.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLCanvasElement)
    const blob = await compressImage(new Blob(['x']))
    expect(canvas.width).toBe(1280)
    expect(canvas.height).toBe(960)
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1280, 960)
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.8)
    expect(blob.type).toBe('image/jpeg')
    expect(close).toHaveBeenCalled()
  })

  it('un fichero que no es imagen falla con un mensaje claro', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('x')))
    await expect(compressImage(new Blob(['no']))).rejects.toThrow(COMPRESS_ERROR)
  })
})
