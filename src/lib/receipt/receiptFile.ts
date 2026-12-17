import { normalizeText, readPdfText } from '@/lib/documentText'
import { failure, type Result } from '@/lib/result'
import { parseReceipt, type ParsedReceipt } from './parseReceipt'

export const MAX_RECEIPT_BYTES = 2 * 1024 * 1024
export const MAX_RECEIPT_PAGES = 3

const WRONG_TYPE = 'Sube el PDF del ticket.'
const TOO_BIG = 'El archivo es demasiado grande para ser un ticket.'
const TOO_MANY_PAGES = 'El PDF tiene demasiadas páginas para ser un ticket.'
const SCANNED = 'Este PDF no tiene texto. Sube el ticket digital que llega por correo, no una foto.'
const READ_FAILED = 'No hemos podido leer el archivo. Vuelve a descargar el ticket del correo.'

const isPdf = (file: File) => file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf'

// PDF del ticket digital → texto (pdf.js, en el navegador) → líneas. El PDF no sale del dispositivo.
export async function readReceiptFile(file: File): Promise<Result<ParsedReceipt>> {
  if (!isPdf(file)) return failure(WRONG_TYPE)
  if (file.size > MAX_RECEIPT_BYTES) return failure(TOO_BIG)

  let raw: string
  try {
    const pdf = await readPdfText(file, { maxPages: MAX_RECEIPT_PAGES, tooManyPages: TOO_MANY_PAGES })
    if (pdf.error) return pdf
    raw = pdf.data
  } catch {
    return failure(READ_FAILED)
  }

  const text = normalizeText(raw)
  if (text.length === 0) return failure(SCANNED)
  return parseReceipt(text)
}
