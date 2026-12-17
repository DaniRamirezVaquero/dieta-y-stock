import { isValidISODate } from '@/lib/dates'
import { failure, success, type Result } from '@/lib/result'

const NOT_MERCADONA = 'Esto no parece un ticket de Mercadona. Sube el PDF del ticket digital.'
const NO_LINES =
  'No hemos encontrado productos en el ticket. Puede que Mercadona haya cambiado el formato: añade la compra a mano desde Stock.'
const NO_DATE_OR_CODE = 'No hemos podido leer la fecha o el número del ticket. Añade la compra a mano desde Stock.'

export type ReceiptLine = {
  // Tal cual en el ticket, sin espacios dobles: «PECHUGA 2 UND».
  description: string
  // Unidades (Cnt.); 1 en las líneas a peso.
  count: number
  // Solo en las líneas a peso.
  weightKg: number | null
  amountCents: number
}

export type ParsedReceipt = {
  // Código de la factura simplificada, p. ej. «0000-000-000001».
  code: string
  purchasedOn: string
  totalCents: number
  // Ya agrupadas por descripción (se suman unidades, peso e importe).
  lines: ReceiptLine[]
  // La suma de los importes coincide con el TOTAL del ticket.
  totalMatches: boolean
  // Líneas de la zona de productos que no se han entendido.
  unreadable: string[]
}

const HEADER_LINES = 5
const DATE = /(\d{2})\/(\d{2})\/(\d{4})\s+\d{2}:\d{2}/
const CODE = /FACTURA SIMPLIFICADA:\s*([0-9-]+)/i
const TABLE_HEADER = /^Cnt\./i
const TOTAL_LINE = /^TOTAL\b/
const TOTAL_AMOUNT = /^TOTAL \(€\) (\d+,\d{2})$/
const PRODUCT = /^(\d{1,3}) (.+?) (\d{1,4},\d{2})(?: (\d{1,4},\d{2}))?$/
const WEIGHT_HEAD = /^(\d{1,3}) (.+)$/
const WEIGHT_DETAIL = /^(\d+,\d{3}) kg (\d+,\d{2}) €\/kg (\d+,\d{2})$/
const CENTS_PER_EURO = 100

// «12,30» → 1230. Enteros en céntimos: nunca float.
const toCents = (text: string) => {
  const [euros, cents] = text.split(',')
  return Number(euros) * CENTS_PER_EURO + Number(cents)
}

const toKg = (text: string) => Number(text.replace(',', '.'))

type Zone = { lines: string[]; totalCents: number | null }

// Solo lo que hay entre la cabecera de la tabla y la línea TOTAL: lo de después (pago, IVA) no se mira.
function productZone(lines: string[]): Zone | null {
  const start = lines.findIndex((line) => TABLE_HEADER.test(line))
  if (start === -1) return null
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((line) => TOTAL_LINE.test(line))
  if (end === -1) return null
  const total = TOTAL_AMOUNT.exec(rest[end])
  return { lines: rest.slice(0, end), totalCents: total ? toCents(total[1]) : null }
}

function readLines(zone: string[]): { lines: ReceiptLine[]; unreadable: string[] } {
  const lines: ReceiptLine[] = []
  const unreadable: string[] = []
  for (let index = 0; index < zone.length; index += 1) {
    const text = zone[index]
    const weight = WEIGHT_DETAIL.exec(zone[index + 1] ?? '')
    const head = WEIGHT_HEAD.exec(text)
    if (weight && head && !PRODUCT.test(text)) {
      lines.push({ description: head[2], count: 1, weightKg: toKg(weight[1]), amountCents: toCents(weight[3]) })
      index += 1
      continue
    }
    const product = PRODUCT.exec(text)
    if (!product) {
      unreadable.push(text)
      continue
    }
    const count = Number(product[1])
    const [, , , first, second] = product
    if (second !== undefined && count > 1 && count * toCents(first) !== toCents(second)) {
      unreadable.push(text)
      continue
    }
    // Con una sola unidad no hay precio unitario: un primer importe suelto es parte de la descripción («REFRESCO 0,33»).
    const merged = second !== undefined && count === 1
    lines.push({
      description: merged ? `${product[2]} ${first}` : product[2],
      count,
      weightKg: null,
      amountCents: toCents(second ?? first),
    })
  }
  return { lines, unreadable }
}

// Junta las líneas con la misma descripción manteniendo el orden de aparición.
function groupByDescription(lines: ReceiptLine[]): ReceiptLine[] {
  const grouped = new Map<string, ReceiptLine>()
  for (const line of lines) {
    const previous = grouped.get(line.description)
    grouped.set(
      line.description,
      previous
        ? {
            description: line.description,
            count: previous.count + line.count,
            weightKg: previous.weightKg === null && line.weightKg === null ? null : (previous.weightKg ?? 0) + (line.weightKg ?? 0),
            amountCents: previous.amountCents + line.amountCents,
          }
        : line,
    )
  }
  return [...grouped.values()]
}

// Texto del ticket digital de Mercadona (sacado con pdf.js) → líneas de producto. Nada de la sección de pago sale de aquí.
export function parseReceipt(text: string): Result<ParsedReceipt> {
  const rows = text
    .split('\n')
    .map((row) => row.replace(/\s+/g, ' ').trim())
    .filter((row) => row.length > 0)

  if (!rows.slice(0, HEADER_LINES).some((row) => /MERCADONA/i.test(row))) return failure(NOT_MERCADONA)

  const date = DATE.exec(rows.join('\n'))
  const isoDate = date ? `${date[3]}-${date[2]}-${date[1]}` : null
  const code = CODE.exec(rows.join('\n'))
  if (!isoDate || !isValidISODate(isoDate) || !code) return failure(NO_DATE_OR_CODE)

  const zone = productZone(rows)
  if (!zone) return failure(NO_LINES)
  const read = readLines(zone.lines)
  if (read.lines.length === 0) return failure(NO_LINES)

  const lines = groupByDescription(read.lines)
  const sum = lines.reduce((total, line) => total + line.amountCents, 0)
  return success({
    code: code[1],
    purchasedOn: isoDate,
    totalCents: zone.totalCents ?? sum,
    lines,
    totalMatches: zone.totalCents !== null && zone.totalCents === sum,
    unreadable: read.unreadable,
  })
}
