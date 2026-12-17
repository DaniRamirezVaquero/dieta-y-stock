import { beforeEach, describe, expect, it, vi } from 'vitest'
import ticket from './fixtures/mercadona-2026-10-24.txt?raw'

const mocks = vi.hoisted(() => ({ getDocument: vi.fn(), destroy: vi.fn() }))
vi.mock('pdfjs-dist', () => ({ getDocument: mocks.getDocument, GlobalWorkerOptions: {} }))
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: 'worker.js' }))

import { MAX_RECEIPT_BYTES, MAX_RECEIPT_PAGES, readReceiptFile } from './receiptFile'

type Item = { str: string; transform: number[]; hasEOL?: boolean }

// Como sale de pdf.js en el ticket real: un fragmento vacío con salto de línea delante de cada línea.
function itemsOf(text: string): Item[] {
  return text
    .trim()
    .split('\n')
    .flatMap((line, index): Item[] => [
      { str: '', transform: [1, 0, 0, 1, 0, 800 - index * 10], hasEOL: true },
      { str: line, transform: [1, 0, 0, 1, 0, 800 - index * 10] },
    ])
}

function pdfOf(pages: Item[][]) {
  return {
    destroy: mocks.destroy,
    promise: Promise.resolve({
      numPages: pages.length,
      getPage: async (number: number) => ({ getTextContent: async () => ({ items: pages[number - 1] }) }),
    }),
  }
}

const pdfFile = (name = 'ticket.pdf', size = 10, type = 'application/pdf') => {
  const file = new File(['x'], name, { type })
  Object.defineProperty(file, 'size', { value: size })
  return file
}

beforeEach(() => {
  mocks.getDocument.mockReset()
  mocks.destroy.mockReset()
})

describe('readReceiptFile', () => {
  it('lee el ticket real: 36 líneas que cuadran con el total', async () => {
    mocks.getDocument.mockReturnValue(pdfOf([itemsOf(ticket)]))
    const result = await readReceiptFile(pdfFile())
    expect(result.error).toBeNull()
    expect(result.data?.lines).toHaveLength(36)
    expect(result.data?.totalMatches).toBe(true)
    expect(mocks.destroy).toHaveBeenCalled()
  })

  it('rechaza lo que no es un PDF', async () => {
    const result = await readReceiptFile(pdfFile('ticket.png', 10, 'image/png'))
    expect(result.error?.message).toBe('Sube el PDF del ticket.')
  })

  it('rechaza un archivo demasiado grande', async () => {
    const result = await readReceiptFile(pdfFile('ticket.pdf', MAX_RECEIPT_BYTES + 1))
    expect(result.error?.message).toMatch(/demasiado grande/)
  })

  it('rechaza un PDF con demasiadas páginas', async () => {
    mocks.getDocument.mockReturnValue(pdfOf(Array.from({ length: MAX_RECEIPT_PAGES + 1 }, () => itemsOf(ticket))))
    const result = await readReceiptFile(pdfFile())
    expect(result.error?.message).toMatch(/demasiadas páginas/)
  })

  it('avisa si el PDF no tiene texto', async () => {
    mocks.getDocument.mockReturnValue(pdfOf([[]]))
    const result = await readReceiptFile(pdfFile())
    expect(result.error?.message).toMatch(/no tiene texto/)
  })

  it('avisa si pdf.js no puede abrirlo', async () => {
    mocks.getDocument.mockReturnValue({ destroy: mocks.destroy, promise: Promise.reject(new Error('corrupto')) })
    const result = await readReceiptFile(pdfFile())
    expect(result.error?.message).toMatch(/Vuelve a descargar/)
  })

  it('devuelve el error del parser si no es de Mercadona', async () => {
    mocks.getDocument.mockReturnValue(pdfOf([itemsOf('LIDL\nOtra cosa')]))
    const result = await readReceiptFile(pdfFile())
    expect(result.error?.message).toMatch(/Mercadona/)
  })
})
