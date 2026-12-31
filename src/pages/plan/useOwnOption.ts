import { findOwnRow } from '@/lib/dietOptions'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { choicesInput, draftFromDiet, offeredOptions, toggleOption } from '@/lib/dietChoices'
import { LIGHT_MEALS } from '@/lib/dietOptions'
import { setDietChoices, type Diet, type DietChoicesInput } from '@/lib/diets'
import { createOwnOption, duplicateOf, type OwnOption, type OwnOptionInput } from '@/lib/ownOption'
import { savePlan, setPersonChoices } from '@/lib/plan'
import type { PlannedMeal } from '@/lib/planResolve'
import type { PlanWeek } from '@/lib/planWeek'
import { todayMealPath } from '@/routes/paths'
import {
  batchExitNotice,
  ownOptionFailedNotice,
  ownOptionNotice,
  ownOptionTodayNotice,
  seeInTodayLabel,
} from './planText'
import type { PlanNotice } from './usePlanActions'

// Solo marca esa fila: el borrador sale de las marcas guardadas tal cual (sin normalizar bloques) y la bebida del
// desayuno no se toca (sin elegir sigue sin elegir).
export function markOnly(diet: Diet, optionId: string): DietChoicesInput {
  const saved = { ...draftFromDiet(diet), options: Object.fromEntries(diet.slots.flatMap(offeredOptions).map((o) => [o.id, o.selected])) }
  const input = choicesInput(diet, toggleOption(saved, optionId, true))
  return { ...input, drink: diet.breakfastDrink.chosen ? input.drink : null }
}

export const mealParam = (meal: { date: string; meal: string }) => `${meal.date}.${meal.meal}`

type Message = { key: string } & Pick<PlanNotice, 'text' | 'action'>

type UseOwnOption = {
  householdId: string | undefined
  monday: string
  // El «hoy» de la app (respeta el inicio del día) y quién mira: deciden el aviso con «Ver … en Hoy».
  today: string
  viewerId: string | undefined
  // El resultado se dice en la tarjeta de la comida, junto al botón al que vuelve el foco.
  announce: (message: Message) => void
  messageKey: (meal: PlannedMeal) => string
  reload: () => Promise<void>
}

// «Nueva opción» es una ruta (?opcion=<fecha>.<comida>): el atrás del móvil vuelve al plan y un refresco la conserva.
export function useOwnOption({ householdId, monday, today, viewerId, announce, messageKey, reload }: UseOwnOption) {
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
  const pending = useRef<Message | null>(null)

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

  // Deja la opción elegida ese día para `recipients`. Para toda la casa es la elección de la casa (y ninguna propia la
  // tapa); para una sola persona, la suya, y las demás conservan exactamente lo que comían. `remarked`: se ha marcado
  // en la dieta una fila que no lo estaba, así que la opción por defecto del bloque puede cambiar.
  const select = async (week: PlanWeek, meal: PlannedMeal, optionId: string, recipients: string[], everyone: boolean, remarked: boolean, dropped: Array<{ date: string; meal: PlannedMeal['meal'] }>) => {
    const at = { date: meal.date, meal: meal.meal }
    if (everyone) {
      const chosen = await savePlan(householdId!, [{ ...at, optionId }], dropped)
      // Todas las guardadas, también las que coincidían con la de la casa de antes: taparían la nueva.
      const overrides = week.records.personChoices.filter((choice) => choice.date === meal.date && choice.meal === meal.meal && choice.optionId)
      if (chosen.error || overrides.length === 0) return chosen
      return setPersonChoices(householdId!, overrides.map(({ userId }) => ({ ...at, userId, optionId: null })))
    }
    // Sin elección guardada, lo que toca sale del turno o de la primera marcada, y una opción más lo cambia: se fija
    // lo que había para quienes siguen la de la casa.
    if (meal.isDefault && meal.option && (remarked || LIGHT_MEALS.includes(meal.meal))) {
      const pinned = await savePlan(householdId!, [{ ...at, optionId: meal.option.id }], [])
      if (pinned.error) return pinned
    }
    return setPersonChoices(householdId!, recipients.map((userId) => ({ ...at, userId, optionId })))
  }

  // «para Ana», «para los dos»; con una sola persona en casa no hace falta decirlo.
  const whoText = (week: PlanWeek, recipients: string[], everyone: boolean): string => {
    if (week.people.length < 2) return ''
    if (everyone) return week.people.length === 2 ? ' para los dos' : ' para todos'
    return ` para ${week.people.find((person) => person.userId === recipients[0])?.name ?? ''}`
  }

  // Elegida ya la opción para ese día: si no iba a la tanda de ese plato, la comida sale de ella; se espera a la
  // semana nueva (así la tarjeta ya enseña la opción al volver) y se dice en la tarjeta.
  const choose = async (week: PlanWeek, meal: PlannedMeal, optionId: string, name: string, dishIds: string[], recipients: string[], remarked = false) => {
    const target = mealParam(meal)
    const everyone = recipients.length === 0 || recipients.length >= week.people.length
    const batch = week.records.batches.find((candidate) => candidate.id === meal.batchId)
    // Una sola persona con otra opción ya sale sola de la tanda (batchOptOuts).
    const leaves = everyone && batch && !dishIds.includes(batch.dishId)
    const dropped = leaves ? [{ date: meal.date, meal: meal.meal }] : []
    const chosen = await select(week, meal, optionId, recipients, everyone, remarked, dropped)
    await reload()
    const dish = leaves ? week.dishes.get(batch.dishId) : undefined
    const exit =
      !chosen.error && batch && dish ? ` ${batchExitNotice(meal, dish.name, batch.meals.length <= 2)}` : ''
    const key = messageKey(meal)
    const forViewerOnly = week.people.length < 2 || (!everyone && recipients[0] === viewerId)
    const message: Message =
      !chosen.error && meal.date === today
        ? {
            key,
            text: ownOptionTodayNotice(name, whoText(week, recipients, everyone)) + exit,
            action: { label: seeInTodayLabel(meal.meal), to: todayMealPath(meal.meal, forViewerOnly ? 'mine' : 'house') },
          }
        : { key, text: ownOptionNotice(name, meal.date, !chosen.error) + exit }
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
  const save = (week: PlanWeek, meal: PlannedMeal, input: OwnOptionInput, recipients: string[]) =>
    working(meal, input.name, async () => {
      const created = await createOwnOption(
        householdId!,
        meal.meal,
        { name: input.name, description: input.description, items: input.items, lightDinner: input.lightDinner },
        { slotId: meal.slot.id, allDays: input.allDays },
      )
      if (created.error) return { message: created.error.message, duplicateId: duplicateOf(created) }
      const optionId = created.data.optionId
      if (!optionId) return { message: 'No se ha podido llevar a esta dieta. Inténtalo de nuevo.' }
      const dishIds = input.items.flatMap((item) => ('dishId' in item ? [item.dishId] : []))
      await choose(week, meal, optionId, input.name, dishIds, recipients)
      return null
    })

  // «Usar la existente»: la elige para ese día y, si estaba desmarcada en esta dieta, la marca.
  const useExisting = (week: PlanWeek, meal: PlannedMeal, diet: Diet, existing: OwnOption, recipients: string[]) =>
    working(meal, existing.name, async () => {
      const row = findOwnRow(meal.slot.allOptions, existing.id)
      if (!row) return { message: 'Esa opción no está en esta dieta. Edítala o cámbiale el nombre a la tuya.' }
      const marked = row.selected || row.twins?.some((twin) => twin.selected) === true
      if (!marked) {
        const result = await setDietChoices(householdId!, diet.id, markOnly(diet, row.id))
        if (result.error) return { message: result.error.message }
      }
      const dishIds = existing.items.flatMap((item) => (item.dishId ? [item.dishId] : []))
      await choose(week, meal, row.id, existing.name, dishIds, recipients, !marked)
      return null
    })

  return { param, saving, error, duplicateId, open, close, save, useExisting }
}
