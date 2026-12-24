import { describe, expect, it } from 'vitest'
import { signAction, verifyAction } from './actionToken.ts'

const claims = { h: 'house', u: 'user', d: '2026-12-24', e: 2000 }

describe('token de los botones del aviso', () => {
  it('vale con su secreto y antes de caducar', async () => {
    const token = await signAction('secreto', claims)
    expect(await verifyAction('secreto', token, 1999)).toEqual(claims)
  })

  it('no vale caducado, con otro secreto, sin secreto ni tocado', async () => {
    const token = await signAction('secreto', claims)
    const [body, signature] = token.split('.')
    const other = await signAction('secreto', { ...claims, u: 'otra' })
    expect(await verifyAction('secreto', token, 2000)).toBeNull()
    expect(await verifyAction('distinto', token, 1)).toBeNull()
    expect(await verifyAction('', token, 1)).toBeNull()
    expect(await verifyAction('secreto', `${other.split('.')[0]}.${signature}`, 1)).toBeNull()
    expect(await verifyAction('secreto', body, 1)).toBeNull()
    expect(await verifyAction('secreto', `${token}.x`, 1)).toBeNull()
    expect(await verifyAction('secreto', 42, 1)).toBeNull()
  })
})
