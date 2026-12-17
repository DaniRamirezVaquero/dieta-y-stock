import { useEffect, useRef, useState, type RefObject } from 'react'
import { useSearchParams } from 'react-router'
import type { MealType } from '@/lib/dietLabels'
import { dayPhrase, mealList, missingDays, type CopySource, type MissingDay } from '@/lib/dietRepeats'
import { copyDietDays, fetchDiet, type Diet } from '@/lib/diets'

// La fila desde la que se abrió «Copiar de…»: el día y la comida que falta.
export type CopyTarget = Pick<MissingDay, 'week' | 'weekday'> & { meal: MealType }

export const copyButtonId = ({ week, weekday, meal }: CopyTarget) => `copy-${week}-${weekday}-${meal}`

// Parámetro con el que llega el enlace de «Plan»: ?copiar=<semana>-<día>.
const PARAM = 'copiar'

const copiedMessage = (target: CopyTarget, meals: MealType[], showWeek: boolean) =>
  `Copiado al ${dayPhrase(target.week, target.weekday, showWeek)}: ${mealList(meals, 'y')}.`

const filledMessage = (target: CopyTarget, showWeek: boolean) =>
  `El ${dayPhrase(target.week, target.weekday, showWeek)} ya tenía ${mealList([target.meal], 'y')}: no se ha copiado nada.`

// Si la fila desde la que se copiaba sigue sin su comida.
const stillMissing = (diet: Diet, { week, weekday, meal }: CopyTarget) =>
  missingDays(diet.slots, diet.rotationWeeks, 'any').some(
    (day) => day.week === week && day.weekday === weekday && day.meals.includes(meal),
  )

type CopyDayInput = {
  householdId: string | undefined
  diet: Diet | null
  onReload: (diet: Diet) => void
  // El aviso de «hecho», que recibe el foco cuando desaparece el panel.
  notice: RefObject<HTMLDivElement | null>
}

// Estado de «Copiar de…» en la ficha de la dieta.
export function useCopyDay({ householdId, diet, onReload, notice }: CopyDayInput) {
  const [target, setTarget] = useState<CopyTarget | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [params, setParams] = useSearchParams()
  // Dónde dejar el foco tras pintar: el botón que abrió el panel o el aviso de «hecho».
  const pendingFocus = useRef<string | null>(null)
  const missing = diet ? missingDays(diet.slots, diet.rotationWeeks, 'any') : []

  useEffect(() => {
    const id = pendingFocus.current
    if (id === null) return
    pendingFocus.current = null
    const element = id === 'notice' ? notice.current : document.getElementById(id)
    element?.focus({ preventScroll: id === 'notice' })
  })

  const open = (next: CopyTarget) => {
    if (busy) return
    setTarget(next)
    setError(null)
    setMessage(null)
  }

  const requested = params.get(PARAM)
  useEffect(() => {
    if (!diet || requested === null) return
    const day = missing.find((candidate) => `${candidate.week}-${candidate.weekday}` === requested)
    if (day) open({ week: day.week, weekday: day.weekday, meal: day.meals[0] })
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete(PARAM)
        return next
      },
      { replace: true, preventScrollReset: true },
    )
    // Solo al llegar la dieta o cambiar el parámetro: `missing` y `open` son nuevos en cada render.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [diet, requested])

  const cancel = () => {
    if (target) pendingFocus.current = copyButtonId(target)
    setTarget(null)
  }

  const copy = async (source: CopySource, meals: MealType[]) => {
    if (!householdId || !diet || !target) return
    setBusy(true)
    setError(null)
    const result = await copyDietDays(
      householdId,
      diet.id,
      meals.map((meal) => ({
        meal,
        fromWeek: source.week,
        fromWeekday: source.weekday,
        toWeek: target.week,
        toWeekday: target.weekday,
      })),
    )
    // También si falla: puede que otra persona haya rellenado el día y no haya que reintentar.
    const fresh = await fetchDiet(diet.id)
    if (fresh.data) onReload(fresh.data)
    setBusy(false)
    const showWeek = diet.rotationWeeks > 1
    if (!result.error) {
      const done = copiedMessage(target, meals, showWeek)
      finish(fresh.data ? done : `${done} Recarga la pantalla para verlo.`)
    } else if (fresh.data && !stillMissing(fresh.data, target)) {
      finish(filledMessage(target, showWeek))
    } else {
      setError(result.error.message)
    }
  }

  // Cierra el panel y cuenta lo que ha pasado.
  const finish = (done: string) => {
    pendingFocus.current = 'notice'
    setMessage(done)
    setTarget(null)
  }

  return { missing, target, busy, error, message, open, cancel, copy, dismiss: () => setMessage(null) }
}

export type CopyDayState = ReturnType<typeof useCopyDay>
