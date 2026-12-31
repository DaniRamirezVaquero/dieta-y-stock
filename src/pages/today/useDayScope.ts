import { useEffect } from 'react'
import { useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { oneOf, usePersistedState } from '@/lib/usePersistedState'
import { scopeFrom, VIEW_PARAM, withScope, type DayScope } from '@/routes/paths'
import type { DayPerson } from './useDayPortions'

const parseScope = oneOf<DayScope>(['mine', 'house'])

// La vista y cómo cambiarla sin añadir pasos al historial. Manda la dirección; sin vista en ella, la última de quien
// mira en este móvil, también después de cerrar la app. La que trae un enlace también se recuerda: si no, los enlaces
// siguientes a «Mi día» (sin parámetro) volverían a la anterior.
export function useDayScope(): [DayScope, (scope: DayScope) => void] {
  const [params, setParams] = useSearchParams()
  const auth = useAuth()
  const userId = auth.status === 'signedIn' ? auth.session.user.id : null
  const [remembered, setRemembered] = usePersistedState<DayScope>(`today:scope:${userId}`, 'mine', { parse: parseScope, storage: 'local' })
  const linked = params.has(VIEW_PARAM) ? scopeFrom(params) : null
  useEffect(() => {
    if (linked) setRemembered(linked)
  }, [linked, setRemembered])
  const setScope = (scope: DayScope) => {
    setRemembered(scope)
    setParams(withScope(params, scope), { replace: true, preventScrollReset: true })
  }
  return [linked ?? remembered, setScope]
}

export type ScopedPeople = {
  // ¿Se puede elegir entre «Mi día» y «Casa»? Con una sola persona (o sin quien mira entre ellas), no.
  choosable: boolean
  // Se está viendo solo lo de quien mira.
  mine: boolean
  shown: DayPerson[]
}

export function scopedPeople(people: DayPerson[], scope: DayScope, userId: string | null): ScopedPeople {
  const me = people.find((person) => person.member.userId === userId)
  const choosable = people.length > 1 && me !== undefined
  if (me && choosable && scope === 'mine') return { choosable, mine: true, shown: [me] }
  return { choosable, mine: false, shown: people }
}
