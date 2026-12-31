import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))

import {
  canSeeProgress,
  createHousehold,
  fetchInviteCode,
  fetchMembers,
  fetchMyMembership,
  formatInviteCode,
  joinHousehold,
  normalizeInviteCode,
  fetchShoppingMargin,
  renameHousehold,
  setProgressSharing,
  setShoppingMargin,
} from './household'

// Cadena de consulta: cada método devuelve la misma cadena y la espera resuelve `result`.
function queryChain(result: unknown) {
  const chain: Record<string, unknown> = {}
  for (const method of ['select', 'eq', 'order', 'update', 'maybeSingle']) {
    chain[method] = vi.fn(() => chain)
  }
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return chain
}

describe('household', () => {
  beforeEach(() => {
    from.mockReset()
    rpc.mockReset()
  })

  describe('formatInviteCode / normalizeInviteCode', () => {
    it('formatea el código con guion', () => {
      expect(formatInviteCode('ABCD1234')).toBe('ABCD-1234')
    })

    it('normaliza guiones, espacios y minúsculas', () => {
      expect(normalizeInviteCode(' abcd-1234 ')).toBe('ABCD1234')
    })
  })

  describe('fetchMyMembership', () => {
    it('devuelve null si no tiene hogar', async () => {
      from.mockReturnValue(queryChain({ data: null, error: null }))

      expect(await fetchMyMembership('u1')).toEqual({ data: null, error: null })
      expect(from).toHaveBeenCalledWith('household_members')
    })

    it('mapea la fila a Membership', async () => {
      from.mockReturnValue(
        queryChain({
          data: { household_id: 'h1', role: 'admin', display_name: 'Daniel', households: { name: 'Casa' } },
          error: null,
        }),
      )

      expect(await fetchMyMembership('u1')).toEqual({
        data: { householdId: 'h1', householdName: 'Casa', role: 'admin', displayName: 'Daniel' },
        error: null,
      })
    })

    it('propaga el error', async () => {
      from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))

      expect((await fetchMyMembership('u1')).error).toEqual({ message: 'boom' })
    })
  })

  describe('compartir el progreso (#339)', () => {
    const member = { userId: 'u2', role: 'viewer', displayName: 'Pareja', color: 'p2' } as const

    it('lo propio se ve siempre; lo ajeno, salvo que no se comparta', () => {
      expect(canSeeProgress({ ...member, sharesProgress: false }, 'u2')).toBe(true)
      expect(canSeeProgress({ ...member, sharesProgress: false }, 'u1')).toBe(false)
      expect(canSeeProgress(member, 'u1')).toBe(true)
    })

    it('lee la marca de cada persona', async () => {
      from.mockReturnValue(queryChain({ data: [{ user_id: 'u2', role: 'viewer', display_name: 'Pareja', color: 'p2', shares_progress: false }], error: null }))

      expect((await fetchMembers('h1')).data).toEqual([{ ...member, sharesProgress: false }])
    })

    it('sin la columna todavía, lee los miembros sin ella', async () => {
      from
        .mockReturnValueOnce(queryChain({ data: null, error: { message: 'column does not exist' } }))
        .mockReturnValueOnce(queryChain({ data: [{ user_id: 'u2', role: 'viewer', display_name: 'Pareja', color: 'p2' }], error: null }))

      expect((await fetchMembers('h1')).data).toEqual([member])
    })

    it('guarda con la función de la base de datos', async () => {
      rpc.mockResolvedValue({ data: false, error: null })

      expect(await setProgressSharing('h1', false)).toEqual({ data: false, error: null })
      expect(rpc).toHaveBeenCalledWith('set_progress_sharing', { hid: 'h1', shares: false })
    })

    it('si falla al guardar lo dice en español', async () => {
      rpc.mockResolvedValue({ data: null, error: { message: 'boom' } })

      expect((await setProgressSharing('h1', false)).error?.message).toBe('No se ha podido guardar. Inténtalo de nuevo.')
    })
  })

  describe('fetchMembers', () => {
    it('mapea los miembros', async () => {
      from.mockReturnValue(
        queryChain({
          data: [
            { user_id: 'u1', role: 'admin', display_name: 'Daniel', color: 'p1' },
            { user_id: 'u2', role: 'viewer', display_name: 'Pareja', color: 'p2' },
          ],
          error: null,
        }),
      )

      const { data } = await fetchMembers('h1')

      expect(data).toEqual([
        { userId: 'u1', role: 'admin', displayName: 'Daniel', color: 'p1' },
        { userId: 'u2', role: 'viewer', displayName: 'Pareja', color: 'p2' },
      ])
    })

    it('propaga el error', async () => {
      from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))

      expect((await fetchMembers('h1')).error).toEqual({ message: 'boom' })
    })
  })

  describe('createHousehold', () => {
    it('rechaza nombres vacíos sin llamar a la RPC', async () => {
      expect((await createHousehold('  ', 'Daniel')).error).not.toBeNull()
      expect((await createHousehold('Casa', ' ')).error).not.toBeNull()
      expect(rpc).not.toHaveBeenCalled()
    })

    it('rechaza nombres demasiado largos', async () => {
      expect((await createHousehold('x'.repeat(61), 'Daniel')).error).not.toBeNull()
      expect((await createHousehold('Casa', 'x'.repeat(41))).error).not.toBeNull()
    })

    it('llama a la RPC con los nombres recortados', async () => {
      rpc.mockResolvedValue({ data: 'h1', error: null })

      const result = await createHousehold(' Casa ', ' Daniel ')

      expect(rpc).toHaveBeenCalledWith('create_household', { household_name: 'Casa', member_name: 'Daniel' })
      expect(result).toEqual({ data: 'h1', error: null })
    })

    it('propaga el error de la RPC', async () => {
      rpc.mockResolvedValue({ data: null, error: { message: 'already_member' } })

      expect((await createHousehold('Casa', 'Daniel')).error).toEqual({ message: 'already_member' })
    })
  })

  describe('joinHousehold', () => {
    it('valida la longitud del código sin llamar a la RPC', async () => {
      const result = await joinHousehold('ab-12', 'Pareja')

      expect(result.error).toEqual({ message: 'El código tiene 8 caracteres.' })
      expect(rpc).not.toHaveBeenCalled()
    })

    it('rechaza un nombre vacío', async () => {
      expect((await joinHousehold('ABCD1234', ' ')).error).not.toBeNull()
    })

    it('normaliza el código antes de llamar a la RPC', async () => {
      rpc.mockResolvedValue({ data: 'h1', error: null })

      await joinHousehold(' abcd-1234 ', 'Pareja')

      expect(rpc).toHaveBeenCalledWith('join_household', { code: 'ABCD1234', member_name: 'Pareja' })
    })

    it('propaga el error de la RPC', async () => {
      rpc.mockResolvedValue({ data: null, error: { message: 'invalid_code' } })

      expect((await joinHousehold('ABCD1234', 'Pareja')).error).toEqual({ message: 'invalid_code' })
    })
  })

  describe('fetchInviteCode', () => {
    it('devuelve el código', async () => {
      rpc.mockResolvedValue({ data: 'ABCD1234', error: null })

      expect(await fetchInviteCode('h1')).toEqual({ data: 'ABCD1234', error: null })
      expect(rpc).toHaveBeenCalledWith('get_invite_code', { hid: 'h1' })
    })

    it('propaga el error', async () => {
      rpc.mockResolvedValue({ data: null, error: { message: 'boom' } })

      expect((await fetchInviteCode('h1')).error).toEqual({ message: 'boom' })
    })
  })

  describe('renameHousehold', () => {
    it('rechaza un nombre vacío', async () => {
      expect((await renameHousehold('h1', ' ')).error).not.toBeNull()
      expect(from).not.toHaveBeenCalled()
    })

    it('devuelve el nuevo nombre si se actualiza la fila', async () => {
      from.mockReturnValue(queryChain({ data: [{ id: 'h1' }], error: null }))

      expect(await renameHousehold('h1', ' Casa nueva ')).toEqual({ data: 'Casa nueva', error: null })
    })

    it('avisa cuando RLS no actualiza ninguna fila', async () => {
      from.mockReturnValue(queryChain({ data: [], error: null }))

      expect((await renameHousehold('h1', 'Casa')).error).toEqual({
        message: 'Solo quien administra la casa puede cambiar esto.',
      })
    })

    it('traduce el error técnico a un mensaje de usuario', async () => {
      from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))

      expect((await renameHousehold('h1', 'Casa')).error).toEqual({
        message: 'No se ha podido guardar el nombre. Inténtalo de nuevo.',
      })
    })
  })
  describe('margen de la compra', () => {
    it('lee el margen de la casa', async () => {
      from.mockReturnValue(queryChain({ data: { shopping_margin_pct: 12 }, error: null }))
      expect(await fetchShoppingMargin('h1')).toEqual({ data: 12, error: null })
    })

    it('falla con mensaje si no se puede leer', async () => {
      from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))
      expect((await fetchShoppingMargin('h1')).error).not.toBeNull()
    })

    it('guarda con la RPC', async () => {
      rpc.mockResolvedValue({ data: 8, error: null })
      expect(await setShoppingMargin('h1', 8)).toEqual({ data: 8, error: null })
      expect(rpc).toHaveBeenCalledWith('set_shopping_margin', { hid: 'h1', pct: 8 })
    })

    it.each([-1, 21, 2.5, Number.NaN])('rechaza %s sin llamar al servidor', async (pct) => {
      expect((await setShoppingMargin('h1', pct)).error).not.toBeNull()
      expect(rpc).not.toHaveBeenCalled()
    })

    it('traduce el error técnico', async () => {
      rpc.mockResolvedValue({ data: null, error: { message: 'not_member' } })
      expect((await setShoppingMargin('h1', 5)).error).toEqual({ message: 'No se ha podido guardar el margen. Inténtalo de nuevo.' })
    })
  })
})
