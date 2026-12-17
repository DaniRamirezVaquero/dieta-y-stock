import { failure, success, type Result } from '@/lib/result'

export const MAX_FILE_BYTES = 10 * 1024 * 1024
export const MAX_PDF_PAGES = 20
export const MIN_TEXT_CHARS = 200
export const MAX_TEXT_CHARS = 60_000
// Dos líneas del PDF son la misma si sus coordenadas Y difieren menos que esto.
const SAME_LINE_TOLERANCE = 2

const TOO_BIG = 'El archivo pasa de 10 MB. Prueba con una versión más pequeña de la dieta.'
const WRONG_TYPE = 'Sube un PDF o un Word (.docx).'
const TOO_MANY_PAGES = 'El PDF tiene más de 20 páginas. Sube solo las páginas de la dieta.'
const SCANNED = 'Este PDF no tiene texto (parece escaneado). Usa copiar y pegar con Gemini, que lee imágenes.'
const EMPTY_WORD = 'El Word está vacío.'
const TOO_LONG = 'El documento es demasiado largo para importarlo de una vez.'
const READ_FAILED = 'No hemos podido leer el archivo. Prueba a guardarlo otra vez como PDF.'

const PDF_MIME = 'application/pdf'
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

export type TextItem = { str: string; transform: number[]; hasEOL?: boolean }

// pdf.js entrega fragmentos sueltos: se juntan en líneas cuando la coordenada Y no cambia.
export function linesFromTextItems(items: ReadonlyArray<TextItem>): string {
  let out = ''
  let line = ''
  let lastY: number | null = null
  for (const item of items) {
    const y = item.transform[5]
    if (lastY !== null && Math.abs(y - lastY) > SAME_LINE_TOLERANCE) {
      out += `${line.trimEnd()}\n`
      line = ''
    }
    line += item.str + (item.hasEOL ? '\n' : '')
    lastY = y
  }
  return out + line
}

function fileKind(file: File): 'pdf' | 'docx' | null {
  const name = file.name.toLowerCase()
  if (name.endsWith('.pdf') || file.type === PDF_MIME) return 'pdf'
  if (name.endsWith('.docx') || file.type === DOCX_MIME) return 'docx'
  return null
}

export type PdfLimits = { maxPages: number; tooManyPages: string }

// Texto de un PDF página a página, o el mensaje de `tooManyPages` si pasa del límite. Lanza si pdf.js no puede abrirlo.
export async function readPdfText(file: File, limits: PdfLimits): Promise<Result<string>> {
  const pdfjs = await import('pdfjs-dist')
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  const doc = await task.promise
  // Libera el worker y la memoria del documento también cuando sale por error o por demasiadas páginas.
  try {
    if (doc.numPages > limits.maxPages) return failure(limits.tooManyPages)
    const pages: string[] = []
    for (let number = 1; number <= doc.numPages; number += 1) {
      const content = await (await doc.getPage(number)).getTextContent()
      const items = content.items.filter((item): item is typeof item & TextItem => 'str' in item)
      pages.push(linesFromTextItems(items))
    }
    return success(pages.join('\n\n'))
  } finally {
    await task.destroy()
  }
}

async function wordText(file: File): Promise<string> {
  const mammoth = await import('mammoth')
  return (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value
}

export const normalizeText = (raw: string) => raw.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()

// Saca el texto de un PDF o un Word en el navegador. El documento no sale del dispositivo: solo el texto, a Gemini.
export async function extractDocumentText(file: File): Promise<Result<string>> {
  const kind = fileKind(file)
  if (!kind) return failure(WRONG_TYPE)
  if (file.size > MAX_FILE_BYTES) return failure(TOO_BIG)

  let raw: string
  try {
    if (kind === 'pdf') {
      const pdf = await readPdfText(file, { maxPages: MAX_PDF_PAGES, tooManyPages: TOO_MANY_PAGES })
      if (pdf.error) return pdf
      raw = pdf.data
    } else {
      raw = await wordText(file)
    }
  } catch {
    return failure(READ_FAILED)
  }

  const text = normalizeText(raw)
  if (text.length === 0 && kind === 'docx') return failure(EMPTY_WORD)
  if (text.length < MIN_TEXT_CHARS) return failure(kind === 'pdf' ? SCANNED : EMPTY_WORD)
  if (text.length > MAX_TEXT_CHARS) return failure(TOO_LONG)
  return success(text)
}
