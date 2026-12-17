import { describe, expect, it } from 'vitest'
import ticket from './fixtures/mercadona-2026-10-24.txt?raw'
import { parseReceipt } from './parseReceipt'

function parsed(text: string) {
  const result = parseReceipt(text)
  if (result.error) throw new Error(result.error.message)
  return result.data
}

const line = (receipt: ReturnType<typeof parsed>, description: string) => receipt.lines.find((l) => l.description === description)

describe('parseReceipt con el ticket real (anonimizado)', () => {
  const receipt = parsed(ticket)

  it('lee el código, la fecha y el total', () => {
    expect(receipt.code).toBe('0000-000-000001')
    expect(receipt.purchasedOn).toBe('2026-10-24')
    expect(receipt.totalCents).toBe(12772)
  })

  it('saca 36 líneas distintas que suman el total y no deja nada sin entender', () => {
    expect(receipt.lines).toHaveLength(36)
    expect(receipt.totalMatches).toBe(true)
    expect(receipt.unreadable).toEqual([])
  })

  it('conserva las cifras dentro de la descripción', () => {
    expect(line(receipt, 'PECHUGA 2 UND')).toMatchObject({ count: 1, amountCents: 515 })
    expect(line(receipt, 'Q.BURGOS DESNATADO 6')?.count).toBe(1)
    expect(line(receipt, '+PROTEÍNAS COCO')?.count).toBe(1)
  })

  it('lee cantidad, precio unitario e importe', () => {
    expect(line(receipt, 'ATUN CLARO NATURAL')).toMatchObject({ count: 2, amountCents: 840 })
    expect(line(receipt, 'FONT NATURA 8L')?.count).toBe(3)
  })

  it('agrupa las líneas repetidas', () => {
    expect(line(receipt, 'RESERVA LONCHAS')).toMatchObject({ count: 2, amountCents: 900 })
  })

  it('no deja salir nada de la sección de pago', () => {
    const json = JSON.stringify(receipt)
    expect(json).not.toMatch(/TARJ/i)
    expect(json).not.toContain('****')
    expect(json).not.toMatch(/MASTERCARD|DEBIT/i)
    expect(json).not.toContain('Importe:')
    expect(json).not.toMatch(/IVA|BASE IMP/)
    expect(Object.keys(receipt).sort()).toEqual(['code', 'lines', 'purchasedOn', 'totalCents', 'totalMatches', 'unreadable'])
  })

  it('da lo mismo con una línea vacía entre cada línea (como sale de pdf.js)', () => {
    expect(parsed(ticket.trim().split('\n').join('\n\n'))).toEqual(receipt)
  })
})

describe('parseReceipt, casos sueltos', () => {
  const head = 'MERCADONA, S.A. A-46103834\n24/10/2026 20:00 OP: 1\nFACTURA SIMPLIFICADA: 1-2-3\nCnt. Descripción P. Unit Importe\n'

  it('entiende una línea a peso en dos filas', () => {
    const receipt = parsed(`${head}1 PLATANO\n0,856 kg 2,09 €/kg 1,79\nTOTAL (€) 1,79`)
    expect(receipt.lines).toEqual([{ description: 'PLATANO', count: 1, weightKg: 0.856, amountCents: 179 }])
    expect(receipt.totalMatches).toBe(true)
  })

  it('suma el peso de dos líneas a peso iguales', () => {
    const receipt = parsed(`${head}1 PLATANO\n0,500 kg 2,00 €/kg 1,00\n1 PLATANO\n0,250 kg 2,00 €/kg 0,50\nTOTAL (€) 1,50`)
    expect(receipt.lines).toEqual([{ description: 'PLATANO', count: 2, weightKg: 0.75, amountCents: 150 }])
  })

  it('avisa si la suma no cuadra con el total', () => {
    const receipt = parsed(`${head}1 PAN 1,00\nTOTAL (€) 2,50`)
    expect(receipt.totalMatches).toBe(false)
    expect(receipt.totalCents).toBe(250)
  })

  it('apunta como no entendida una línea rara de la zona de productos', () => {
    const receipt = parsed(`${head}1 PAN 1,00\nALGO RARO SIN PRECIO\nTOTAL (€) 1,00`)
    expect(receipt.unreadable).toEqual(['ALGO RARO SIN PRECIO'])
    expect(receipt.lines).toHaveLength(1)
  })

  it('usa la suma si la línea TOTAL no se entiende, y no cuadra', () => {
    const receipt = parsed(`${head}1 PAN 1,00\nTOTAL otra cosa`)
    expect(receipt.totalCents).toBe(100)
    expect(receipt.totalMatches).toBe(false)
  })

  it('un importe suelto tras una sola unidad es parte de la descripción', () => {
    const receipt = parsed(`${head}1 REFRESCO 0,33 1,20
TOTAL (€) 1,20`)
    expect(receipt.lines).toEqual([{ description: 'REFRESCO 0,33', count: 1, weightKg: null, amountCents: 120 }])
    expect(receipt.totalMatches).toBe(true)
  })

  it('cantidad × precio unitario debe dar el importe; si no, la línea es ilegible', () => {
    const bad = parsed(`${head}1 PAN 1,00
2 ATUN 4,20 9,99
TOTAL (€) 1,00`)
    expect(bad.unreadable).toEqual(['2 ATUN 4,20 9,99'])
    expect(bad.lines).toHaveLength(1)
    expect(parsed(`${head}2 ATUN 4,20 8,40
TOTAL (€) 8,40`).unreadable).toEqual([])
  })

  it('rechaza lo que no es de Mercadona', () => {
    expect(parseReceipt('LIDL\nCnt.\n1 PAN 1,00\nTOTAL (€) 1,00').error?.message).toMatch(/Mercadona/)
  })

  it('rechaza un ticket sin fecha', () => {
    expect(parseReceipt('MERCADONA\nFACTURA SIMPLIFICADA: 1-2-3\nCnt.\n1 PAN 1,00\nTOTAL (€) 1,00').error?.message).toMatch(/fecha/)
  })

  it('rechaza un ticket con fecha imposible', () => {
    const text = 'MERCADONA\n31/02/2026 20:36\nFACTURA SIMPLIFICADA: 1-2-3\nCnt.\n1 PAN 1,00\nTOTAL (€) 1,00'
    expect(parseReceipt(text).error?.message).toMatch(/fecha/)
  })

  it('rechaza un ticket sin número de factura', () => {
    expect(parseReceipt('MERCADONA\n24/10/2026 20:00\nCnt.\n1 PAN 1,00\nTOTAL (€) 1,00').error?.message).toMatch(/número/)
  })

  it('rechaza un ticket sin productos o sin la tabla', () => {
    expect(parseReceipt(`${head}TOTAL (€) 0,00`).error?.message).toMatch(/No hemos encontrado productos/)
    expect(parseReceipt('MERCADONA\n24/10/2026 20:00\nFACTURA SIMPLIFICADA: 1-2-3\n1 PAN 1,00').error?.message).toMatch(
      /No hemos encontrado productos/,
    )
  })
})
