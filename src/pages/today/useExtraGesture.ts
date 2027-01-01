import { useCallback, useEffect, useRef, useState } from 'react'
import type { ExtraMeal } from '@/lib/extraMeals'
import type { AdditionNotice } from './useAdditions'
import { BARS_MS, END_MS, FOLD_MS } from './useCelebration'

// Lo que la tarjeta puntual entrega al confirmar bien: a quién, si estaba desplegada y el aviso con su «Deshacer».
export type ExtraConfirmed = { userIds: string[]; wasOpen: boolean; notice: AdditionNotice }

export type ExtraGesturePhase = 'cover' | 'fold' | 'bars'

type State = { id: string; userIds: string[]; wasOpen: boolean; phase: ExtraGesturePhase | 'done' }

const withConfirmed = (extra: ExtraMeal, userIds: string[], confirmedAt: string | null): ExtraMeal => ({
  ...extra,
  people: extra.people.map((person) =>
    userIds.includes(person.userId) ? { ...person, confirmedAt: confirmedAt === null ? null : (person.confirmedAt ?? confirmedAt) } : person,
  ),
})

// El gesto de la puntual recién confirmada (issue 448), como el de las comidas (issue 109) pero sin espera de llegada:
// 'cover' cae la tapa sobre la tarjeta como estaba, 'fold' se recoge ya confirmada y 'bars' las barras del día cuentan
// lo comido (aunque los datos hayan llegado antes). El aviso sale con las barras.
export function useExtraGesture(extras: ExtraMeal[], onNotice: (notice: AdditionNotice) => void) {
  const [state, setState] = useState<State | null>(null)
  const notice = useRef<AdditionNotice | null>(null)
  const notify = useRef(onNotice)
  useEffect(() => {
    notify.current = onNotice
  })
  const announce = useCallback(() => {
    if (notice.current) notify.current(notice.current)
    notice.current = null
  }, [])

  // Acabado el gesto y con los datos ya al día, no queda nada que tapar.
  const current = state && extras.find((extra) => extra.id === state.id)
  if (state?.phase === 'done' && current?.people.every((person) => !state.userIds.includes(person.userId) || person.confirmedAt !== null)) {
    setState(null)
  }

  const start = (id: string, confirmed: ExtraConfirmed) => {
    notice.current = confirmed.notice
    setState({ id, userIds: confirmed.userIds, wasOpen: confirmed.wasOpen, phase: 'cover' })
  }
  // Tocar la tarjeta a mitad corta el gesto y deja el estado final.
  const finish = useCallback(() => {
    announce()
    setState((previous) => previous && { ...previous, phase: 'done' })
  }, [announce])
  // «Deshacer»: se olvida todo y mandan los datos.
  const cancel = useCallback(() => {
    notice.current = null
    setState(null)
  }, [])

  const running = state !== null && state.phase !== 'done' ? state.id : null
  useEffect(() => {
    if (running === null) return
    let timers: number[] = []
    const advance = (phase: ExtraGesturePhase) => setState((previous) => previous && previous.phase !== 'done' ? { ...previous, phase } : previous)
    // Como en `useCelebration`: la animación de CSS arranca con el primer pintado.
    const frame = window.requestAnimationFrame(() => {
      timers = [
        window.setTimeout(() => advance('fold'), FOLD_MS),
        window.setTimeout(() => {
          advance('bars')
          announce()
        }, BARS_MS),
        window.setTimeout(finish, END_MS),
      ]
    })
    return () => {
      window.cancelAnimationFrame(frame)
      timers.forEach((timer) => window.clearTimeout(timer))
    }
  }, [running, announce, finish])

  // La tarjeta: bajo la tapa sigue pendiente; desde que se recoge ya está confirmada, hayan llegado o no los datos.
  const cardExtra = (extra: ExtraMeal): ExtraMeal =>
    state?.id === extra.id ? withConfirmed(extra, state.userIds, state.phase === 'cover' ? null : `${extra.date}T00:00:00Z`) : extra
  // Las barras del día: lo confirmado no cuenta hasta su turno.
  const summaryExtras = (list: ExtraMeal[] | undefined) =>
    list?.map((extra) => (state?.id === extra.id && (state.phase === 'cover' || state.phase === 'fold') ? withConfirmed(extra, state.userIds, null) : extra))
  const gestureOf = (id: string) =>
    state?.id === id && state.phase !== 'done' ? { phase: state.phase, wasOpen: state.wasOpen, onEnd: finish } : undefined

  return { start, cancel, cardExtra, summaryExtras, gestureOf }
}
