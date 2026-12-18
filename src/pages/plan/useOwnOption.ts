import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { choicesInput, draftFromDiet, offeredOptions, toggleOption } from '@/lib/dietChoices'
import { setDietChoices, type Diet, type DietChoicesInput } from '@/lib/diets'
import { createOwnOption, duplicateOf, type OwnOption, type OwnOptionInput } from '@/lib/ownOption'
import { savePlan } from '@/lib/plan'
import type { PlannedMeal } from '@/lib/planResolve'
import type { PlanWeek } from '@/lib/planWeek'
import { batchExitNotice, ownOptionFailedNotice, ownOptionNotice } from './planText'

// Solo marca esa fila: el borrador sale de las marcas guardadas tal cual (sin normalizar bloques) y la bebida del
// desayuno no se toca (sin elegir sigue sin elegir).
export function markOnly(diet: Diet, optionId: string): DietChoicesInput {
  const saved = { ...draftFromDiet(diet), options: Object.fromEntries(diet.slots.flatMap(offeredOptions).map((o) => [o.id, o.selected])) }
  const input = choicesInput(diet, toggleOption(saved, optionId, true))
  return { ...input, drink: diet.breakfastDrink.chosen ? input.drink : null }
}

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
  const [failed, setFailed] = useState<{ param: string; message: string; duplicateId: string | null } | null>(null)
  const saving = param !== null && busy.includes(param)
  const error = failed && failed.param === param ? failed.message : null
  const duplicateId = failed && failed.param === param ? failed.duplicateId : null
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

  // Elegida ya la opción para ese día: si no iba a la tanda de ese plato, la comida sale de ella; se espera a la
  // semana nueva (así la tarjeta ya enseña la opción al volver) y se dice en la tarjeta.
  const choose = async (week: PlanWeek, meal: PlannedMeal, optionId: string, name: string, dishIds: string[]) => {
    const target = mealParam(meal)
    const batch = week.records.batches.find((candidate) => candidate.id === meal.batchId)
    const leaves = batch && !dishIds.includes(batch.dishId)
    const dropped = leaves ? [{ date: meal.date, meal: meal.meal }] : []
    const chosen = await savePlan(householdId!, [{ date: meal.date, meal: meal.meal, optionId }], dropped)
    await reload()
    const dish = leaves ? week.dishes.get(batch.dishId) : undefined
    const exit =
      !chosen.error && batch && dish ? ` ${batchExitNotice(meal, dish.name, batch.meals.length <= 2)}` : ''
    const message = { key: messageKey(meal), text: ownOptionNotice(name, meal.date, !chosen.error) + exit }
    if (openParam.current !== target) {
      announce(message)
      return
    }
    pending.current = message
    close()
  }

  // Marca el trabajo de esa comida mientras dura: salir y abrir otra no le pasa el «guardando» ni el error.
  const working = async (meal: PlannedMeal, name: string, run: () => Promise<{ message: string; duplicateId?: string | null } | null>) => {
    const target = mealParam(meal)
    if (!householdId || busy.includes(target)) return
    const done = () => setBusy((now) => now.filter((key) => key !== target))
    setBusy((now) => [...now, target])
    setFailed(null)
    const failure = await run()
    if (!failure) return done()
    done()
    if (openParam.current === target) setFailed({ param: target, message: failure.message, duplicateId: failure.duplicateId ?? null })
    // Ya no está el formulario: se dice en la tarjeta de la comida.
    else announce({ key: messageKey(meal), text: ownOptionFailedNotice(name, failure.message) })
  }

  // Crea la opción de la casa, la lleva a la dieta y la deja elegida ese día. Un nombre repetido no crea nada: el
  // formulario ofrece usar o editar la existente.
  const save = (week: PlanWeek, meal: PlannedMeal, input: OwnOptionInput) =>
    working(meal, input.name, async () => {
      const created = await createOwnOption(
        householdId!,
        meal.meal,
        { name: input.name, description: input.description, items: input.items },
        { slotId: meal.slot.id, allDays: input.allDays },
      )
      if (created.error) return { message: created.error.message, duplicateId: duplicateOf(created) }
      const optionId = created.data.optionId
      if (!optionId) return { message: 'No se ha podido llevar a esta dieta. Inténtalo de nuevo.' }
      const dishIds = input.items.flatMap((item) => ('dishId' in item ? [item.dishId] : []))
      await choose(week, meal, optionId, input.name, dishIds)
      return null
    })

  // «Usar la existente»: la elige para ese día y, si estaba desmarcada en esta dieta, la marca.
  const useExisting = (week: PlanWeek, meal: PlannedMeal, diet: Diet, existing: OwnOption) =>
    working(meal, existing.name, async () => {
      const row = meal.slot.allOptions.find((candidate) => candidate.ownOptionId === existing.id && !candidate.archived)
      if (!row) return { message: 'Esa opción no está en esta dieta. Edítala o cámbiale el nombre a la tuya.' }
      if (!row.selected) {
        const result = await setDietChoices(householdId!, diet.id, markOnly(diet, row.id))
        if (result.error) return { message: result.error.message }
      }
      const dishIds = existing.items.flatMap((item) => (item.dishId ? [item.dishId] : []))
      await choose(week, meal, row.id, existing.name, dishIds)
      return null
    })

  return { param, saving, error, duplicateId, open, close, save, useExisting }
}
