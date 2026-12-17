import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { addOwnOption, type OwnOptionInput } from '@/lib/ownOption'
import { savePlan } from '@/lib/plan'
import type { PlannedMeal } from '@/lib/planResolve'
import type { PlanWeek } from '@/lib/planWeek'
import { batchExitNotice, ownOptionFailedNotice, ownOptionNotice } from './planText'

export const mealParam = (meal: { date: string; meal: string }) => `${meal.date}.${meal.meal}`

type UseOwnOption = {
  householdId: string | undefined
  monday: string
  // El resultado se dice en la tarjeta de la comida, junto al botón al que vuelve el foco.
  announce: (message: { key: string; text: string }) => void
  messageKey: (meal: PlannedMeal) => string
  reload: () => Promise<void>
}

// «Nueva opción» es una ruta (?opcion=<fecha>.<comida>): el atrás del móvil vuelve al plan y un refresco la conserva.
export function useOwnOption({ householdId, monday, announce, messageKey, reload }: UseOwnOption) {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const param = params.get('opcion')
  // Por comida: salir mientras se guarda y abrir otra no le pasa ni el «guardando» ni el error.
  const [busy, setBusy] = useState<string[]>([])
  const [failed, setFailed] = useState<{ param: string; message: string } | null>(null)
  const saving = param !== null && busy.includes(param)
  const error = failed && failed.param === param ? failed.message : null
  // La sub-vista abierta ahora mismo: al acabar de guardar solo se cierra si sigue siendo la misma.
  const openParam = useRef(param)
  const previous = useRef<string | null>(null)
  // Se anuncia con la tarjeta ya pintada: una región que nace con el texto dentro no se lee.
  const pending = useRef<{ key: string; text: string } | null>(null)

  useEffect(() => {
    openParam.current = param
    // Al volver, el foco regresa al «⋯» de la comida que abrió la pantalla, o al título del día si ya no está.
    if (previous.current && !param) {
      const origin = document.querySelector<HTMLElement>(`[data-add-option="${previous.current}"]`)
      ;(origin ?? document.querySelector<HTMLElement>('[data-day-heading]'))?.focus()
      if (pending.current) announce(pending.current)
      pending.current = null
    }
    previous.current = param
  }, [param, announce])

  const open = (meal: PlannedMeal) => {
    setFailed(null)
    setParams({ semana: monday, opcion: mealParam(meal) }, { state: { fromPlan: true } })
  }
  const close = () => {
    setFailed(null)
    if (location.state?.fromPlan) navigate(-1)
    else setParams({ semana: monday }, { replace: true })
  }

  // Crea la opción y la deja elegida ese día; si no iba a la tanda de ese plato, la comida sale de ella.
  const save = async (week: PlanWeek, meal: PlannedMeal, input: OwnOptionInput) => {
    const target = mealParam(meal)
    if (!householdId || busy.includes(target)) return
    const done = () => setBusy((now) => now.filter((key) => key !== target))
    setBusy((now) => [...now, target])
    setFailed(null)
    const added = await addOwnOption(householdId, meal.slot.id, input)
    if (added.error) {
      done()
      if (openParam.current === target) setFailed({ param: target, message: added.error.message })
      // Ya no está el formulario: se dice en la tarjeta de la comida.
      else announce({ key: messageKey(meal), text: ownOptionFailedNotice(input.name, added.error.message) })
      return
    }
    const batch = week.records.batches.find((candidate) => candidate.id === meal.batchId)
    const leaves = batch && !input.items.some((item) => 'dishId' in item && item.dishId === batch.dishId)
    const dropped = leaves ? [{ date: meal.date, meal: meal.meal }] : []
    const chosen = await savePlan(householdId, [{ date: meal.date, meal: meal.meal, optionId: added.data }], dropped)
    // Se espera a la semana nueva: así la tarjeta ya enseña la opción al volver.
    await reload()
    const dish = leaves ? week.dishes.get(batch.dishId) : undefined
    const exit =
      !chosen.error && batch && dish ? ` ${batchExitNotice(meal, dish.name, batch.meals.length <= 2)}` : ''
    const message = { key: messageKey(meal), text: ownOptionNotice(input.name, meal.date, !chosen.error) + exit }
    done()
    if (openParam.current !== target) {
      announce(message)
      return
    }
    pending.current = message
    close()
  }

  return { param, saving, error, open, close, save }
}
