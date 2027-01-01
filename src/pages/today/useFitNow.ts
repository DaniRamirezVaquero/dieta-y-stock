import { useCallback, useEffect, useRef, useState } from 'react'
import { amountText, type Proposal } from '@/lib/fitNow'
import { fetchFitNowData, type FitNowData } from '@/lib/fitNowData'
import { EXTRA_NAME_MAX, itemsMacros } from '@/lib/extraMeals'
import { confirmExtraMeal, deleteExtraMeal, saveExtraMeal } from '@/lib/extraMealsApi'
import type { AdditionNotice } from './useAdditions'
import type { FitNowApi, FitNowState } from './fitNowContext'
import type { DayPerson, DayState } from './useDayPortions'

export const FIT_NOW_SAVE_FAILED = 'No se ha podido apuntar. Inténtalo de nuevo.'
export const FIT_NOW_LEFT_PENDING = 'Se ha guardado, pero sin marcar como hecha. Confírmala o bórrala desde «Hoy».'

type Options = {
  householdId: string | null
  userId: string | null
  day: DayState
  today: string
  now: Date
  onNotice: (notice: AdditionNotice) => void
}

type Loaded = { version: unknown; attempt: number; data: FitNowData | null }

const clock = (now: Date) => `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`

export function useFitNow({ householdId, userId, day, today, now, onNotice }: Options): { api: FitNowApi; sheetUser: string | null; closeSheet: () => void } {
  // Cambia con cada carga del día: tras apuntar o deshacer, lo que sobra se vuelve a mirar.
  const version = day.status === 'ready' ? day.stock : null
  const [wanted, setWanted] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [sheetUser, setSheetUser] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const savingRef = useRef(false)
  const stale = !loaded || loaded.version !== version || loaded.attempt !== attempt

  useEffect(() => {
    if (!wanted || !householdId || version === null) return
    let ignore = false
    fetchFitNowData(householdId, today).then(({ data }) => {
      if (!ignore) setLoaded({ version, attempt, data })
    })
    return () => {
      ignore = true
    }
  }, [wanted, householdId, today, version, attempt])

  const request = useCallback(() => setWanted(true), [])
  const retry = useCallback(() => setAttempt((current) => current + 1), [])

  // Con lo anterior a mano se enseña mientras llega lo nuevo (sin parpadeo), pero sin dejar tocar.
  const state: FitNowState = !loaded
    ? { status: wanted ? 'loading' : 'idle' }
    : loaded.data
      ? { status: 'ready', data: loaded.data }
      : { status: stale ? 'loading' : 'failed' }

  const accept = async (person: DayPerson, proposal: Proposal): Promise<boolean> => {
    if (!householdId || day.status !== 'ready' || savingRef.current) return false
    savingRef.current = true
    setSaving(true)
    setError(null)
    try {
      const items = [{ foodId: proposal.foodId, grams: proposal.grams }]
      const time = clock(now)
      const name = `${proposal.foodName} · ${amountText(proposal)}`.slice(0, EXTRA_NAME_MAX)
      const saved = await saveExtraMeal(
        householdId,
        { id: null, date: today, time, name, away: false, people: [{ userId: person.member.userId, source: 'foods', items, macros: itemsMacros(items, day.catalog.foods) }] },
        today,
      )
      if (saved.error) {
        setError(FIT_NOW_SAVE_FAILED)
        return false
      }
      const { id } = saved.data
      const confirmed = await confirmExtraMeal(householdId, id, person.member.userId)
      if (confirmed.error) {
        const removed = await deleteExtraMeal(householdId, id)
        setError(removed.error ? FIT_NOW_LEFT_PENDING : FIT_NOW_SAVE_FAILED)
        if (removed.error) day.reload()
        return false
      }
      const whose = person.member.userId === userId ? '' : ` a ${person.member.displayName}`
      onNotice({
        message: `Apuntado${whose} a las ${time}: ${amountText(proposal)} de ${proposal.foodName.toLowerCase()}.`,
        undo: () => deleteExtraMeal(householdId, id),
        // «Hoy» anima esta puntual al llegar y al deshacerla.
        extraId: id,
        ownPulse: true,
      })
      setSheetUser(null)
      day.reload()
      return true
    } catch {
      setError(FIT_NOW_SAVE_FAILED)
      return false
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const api: FitNowApi = {
    today,
    userId,
    state,
    request,
    retry,
    open: (id) => {
      setError(null)
      setWanted(true)
      setSheetUser(id)
    },
    accept,
    busy: saving || stale,
    error,
  }
  return { api, sheetUser, closeSheet: () => setSheetUser(null) }
}
