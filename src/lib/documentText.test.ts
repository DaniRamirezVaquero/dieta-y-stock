import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ getDocument: vi.fn(), extractRawText: vi.fn(), destroy: vi.fn() }))
vi.mock('pdfjs-dist', () => ({ getDocument: mocks.getDocument, GlobalWorkerOptions: {} }))
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: 'worker.js' }))
vi.mock('mammoth', () => ({ default: { extractRawText: mocks.extractRawText }, extractRawText: mocks.extractRawText }))

import { extractDocumentText, linesFromTextItems, MAX_FILE_BYTES, MAX_PDF_PAGES, MAX_TEXT_CHARS } from './documentText'

const LONG_TEXT = 'Lunes: lentejas con verduras y pollo. '.repeat(10)

function pdfOf(pages: Array<Array<{ str: string; y: number }>>) {
  return {
    destroy: mocks.destroy,
    promise: Promise.resolve({
      numPages: pages.length,
      getPage: async (number: number) => ({
        getTextContent: async () => ({ items: pages[number - 1].map((item) => ({ str: item.str, transform: [1, 0, 0, 1, 0, item.y] })) }),
      }),
    }),
  }
}
const pdfFile = (name = 'dieta.pdf', size = 10) => {
  const file = new File(['x'], name, { type: 'application/pdf' })
  Object.defineProperty(file, 'size', { value: size })
  return file
}

describe('linesFromTextItems', () => {
  it('junta los fragmentos de la misma altura y separa las líneas', () => {
    const text = linesFromTextItems([
      { str: 'Lunes', transform: [1, 0, 0, 1, 0, 700] },
      { str: ' comida', transform: [1, 0, 0, 1, 40, 700.5] },
      { str: 'Martes', transform: [1, 0, 0, 1, 0, 680] },
      { str: 'fin', transform: [1, 0, 0, 1, 0, 680], hasEOL: true },
    ])
    expect(text).toBe('Lunes comida\nMartesfin\n')
  })
})

describe('extractDocumentText', () => {
  beforeEach(() => {
    mocks.getDocument.mockReset()
    mocks.extractRawText.mockReset()
  })

  it('rechaza un archivo de más de 10 MB', async () => {
    const result = await extractDocumentText(pdfFile('dieta.pdf', MAX_FILE_BYTES + 1))
    expect(result.error?.message).toContain('10 MB')
  })

  it('rechaza un tipo no admitido, también el .doc antiguo', async () => {
    const result = await extractDocumentText(new File(['x'], 'dieta.doc', { type: 'application/msword' }))
    expect(result.error?.message).toBe('Sube un PDF o un Word (.docx).')
  })

  it('lee un PDF con texto, página a página', async () => {
    mocks.getDocument.mockReturnValue(pdfOf([[{ str: LONG_TEXT, y: 700 }], [{ str: 'Segunda página', y: 700 }]]))
    const result = await extractDocumentText(pdfFile())
    expect(result.error).toBeNull()
    expect(result.data).toContain('Lunes: lentejas')
    expect(result.data).toContain('\n\nSegunda página')
  })

  it('un PDF sin texto parece escaneado', async () => {
    mocks.getDocument.mockReturnValue(pdfOf([[{ str: '  ', y: 700 }]]))
    const result = await extractDocumentText(pdfFile())
    expect(result.error?.message).toContain('parece escaneado')
  })

  it('rechaza un PDF de más de 20 páginas', async () => {
    mocks.getDocument.mockReturnValue(pdfOf(Array.from({ length: MAX_PDF_PAGES + 1 }, () => [{ str: 'x', y: 1 }])))
    const result = await extractDocumentText(pdfFile())
    expect(result.error?.message).toContain('20 páginas')
    expect(mocks.destroy).toHaveBeenCalled()
  })

  it('libera el documento PDF tras leerlo', async () => {
    mocks.destroy.mockClear()
    mocks.getDocument.mockReturnValue(pdfOf([[{ str: LONG_TEXT, y: 700 }]]))
    await extractDocumentText(pdfFile())
    expect(mocks.destroy).toHaveBeenCalledTimes(1)
  })

  it('lee un Word', async () => {
    mocks.extractRawText.mockResolvedValue({ value: `${LONG_TEXT}\r\n\r\n\r\n\r\nFin` })
    const file = new File(['x'], 'dieta.docx')
    const result = await extractDocumentText(file)
    expect(result.data).toContain('Fin')
    expect(result.data).not.toContain('\r')
    expect(result.data).not.toContain('\n\n\n')
  })

  it('un Word vacío da su propio mensaje', async () => {
    mocks.extractRawText.mockResolvedValue({ value: '   ' })
    const result = await extractDocumentText(new File(['x'], 'dieta.docx'))
    expect(result.error?.message).toBe('El Word está vacío.')
  })

  it('rechaza un documento demasiado largo', async () => {
    mocks.extractRawText.mockResolvedValue({ value: 'a'.repeat(MAX_TEXT_CHARS + 1) })
    const result = await extractDocumentText(new File(['x'], 'dieta.docx'))
    expect(result.error?.message).toContain('demasiado largo')
  })

  it('una excepción al leer da el mensaje de lectura', async () => {
    mocks.getDocument.mockImplementation(() => {
      throw new Error('corrupto')
    })
    const result = await extractDocumentText(pdfFile())
    expect(result.error?.message).toContain('No hemos podido leer')
  })
})
