import { useEffect, useRef, useState } from 'react'
import { useBlocker } from 'react-router'
import {
  choicesInput,
  draftFromDiet,
  drinkProposal,
  hasChanges,
  needsDrinkProposal,
  validateDraft,
  type ChoiceDraft,
  type DraftError,
  type DrinkDraft,
} from '@/lib/dietChoices'
import { isChoicesConfirmed, markChoicesConfirmed } from '@/lib/dietChoicesConfirmed'
import { isUntouched, matchPreviousDiet, withDefaults, type ChoiceMatch } from '@/lib/dietChoicesMatch'
import { todayISO } from '@/lib/dates'
import { startFromPlan, type PlannedChoice, type PlanStart } from '@/lib/dietChoicesPlan'
import { fetchDiet, fetchDiets, fetchLatestDrink, setDietChoices, type Diet } from '@/lib/diets'
import { fetchFoods, type Food } from '@/lib/foods'
import { fetchOwnOptions, type OwnOption } from '@/lib/ownOption'
import { fetchUpcomingChoices } from '@/lib/plan'

const LOAD_ERROR = 'No hemos podido cargar la dieta. Vuelve a intentarlo en un momento.'
const GONE = 'Esta dieta ya no existe.'

// own: las opciones propias de la casa (si no cargan, no se dice nada de las que esperan).
// match: lo pre-marcado por coincidencia con la dieta anterior (null si no hay o la dieta ya se confirmó).
// planned: lo elegido en «Plan» de hoy en adelante; start: de dónde parte el borrador con eso.
export type ChoicesData = {
  diet: Diet
  foods: Food[]
  proposal: DrinkDraft | undefined
  own: OwnOption[]
  planned: PlannedChoice[]
  start: PlanStart
}

// La dieta anterior (la que acaba donde empieza esta), solo mientras las opciones sigan como las dejó la importación.
async function loadMatch(household: string, diet: Diet, base: ChoiceDraft): Promise<ChoiceMatch | null> {
  if (isChoicesConfirmed(diet.id) || !isUntouched(diet)) return null
  try {
    const diets = await fetchDiets(household)
    const previous = diets.data?.find((candidate) => candidate.startsOn < diet.startsOn)
    if (!previous) return null
    const full = await fetchDiet(previous.id)
    return full.data ? matchPreviousDiet(diet, full.data, base) : null
  } catch {
    return null
  }
}

export function useChoicesData(householdId: string | undefined, dietId: string | undefined) {
  const [data, setData] = useState<ChoicesData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!householdId || !dietId) return
    let ignore = false
    async function load(household: string, id: string) {
      const [diet, foods, own, planned] = await Promise.all([
        fetchDiet(id),
        fetchFoods(household),
        fetchOwnOptions(household),
        fetchUpcomingChoices(household, todayISO()),
      ])
      if (ignore) return
      if (diet.error || foods.error || planned.error) return setLoadError(LOAD_ERROR)
      if (!diet.data) return setLoadError(GONE)
      // Si no se puede mirar la última dieta, la propuesta sale por el nombre de los alimentos.
      const latest = needsDrinkProposal(diet.data) ? (await fetchLatestDrink(household)).data : null
      if (ignore) return
      const proposal = drinkProposal(diet.data, foods.data, latest)
      const base = draftFromDiet(diet.data, proposal)
      const match = await loadMatch(household, diet.data, base)
      if (ignore) return
      const start = startFromPlan(diet.data, match?.draft ?? base, match, planned.data)
      setData({ diet: diet.data, foods: foods.data, proposal, own: own.data ?? [], planned: planned.data, start })
    }
    void load(householdId, dietId)
    return () => {
      ignore = true
    }
  }, [householdId, dietId])

  // Al cambiar de dieta, lo cargado de la anterior no vale.
  return { data: data && data.diet.id === dietId ? data : null, loadError }
}

// El borrador de la pantalla: se edita, se valida y se guarda de una vez.
export function useDietChoices(householdId: string, data: ChoicesData) {
  const [diet, setDiet] = useState(data.diet)
  const [base, setBase] = useState<ChoiceDraft>(data.start.base)
  const [draft, setDraft] = useState(base)
  const [proposed, setProposed] = useState(data.proposal !== undefined)
  const [error, setError] = useState<DraftError | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const statusRef = useRef<HTMLParagraphElement>(null)
  const dirty = hasChanges(base, draft)
  // Con cambios sin guardar, salir de la pantalla pide confirmación.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname,
  )

  // El botón de guardar desaparece al guardar: el foco pasa al aviso, que sube para dejar a la vista lo que sigue.
  useEffect(() => {
    if (!saved) return
    statusRef.current?.focus({ preventScroll: true })
    statusRef.current?.scrollIntoView?.({ block: 'start' })
  }, [saved])

  // Si se intentó salir mientras se guardaba, ya no hay nada que perder: la salida sigue.
  useEffect(() => {
    if (saved && blocker.state === 'blocked') blocker.proceed()
  }, [saved, blocker])

  function edit(next: ChoiceDraft) {
    // Mientras se guarda no se admiten cambios: la recarga los pisaría.
    if (saving) return
    setDraft(next)
    setError(null)
    setSaveError(null)
    setSaved(false)
  }

  // Tras pintar el error: si estaba en una semana plegada, para entonces ya se ha abierto.
  useEffect(() => {
    if (!error) return
    const input = rootRef.current?.querySelector<HTMLInputElement>(`[data-choice-key="${error.key}"] input`)
    input?.focus({ preventScroll: true })
    input?.scrollIntoView?.({ block: 'center' })
  }, [error])

  async function save() {
    if (saving) return
    // Lo que no se ha elegido se queda con la primera opción.
    const toSave = withDefaults(diet, draft)
    const invalid = validateDraft(diet, toSave)
    setError(invalid)
    if (invalid) return
    setSaving(true)
    setSaveError(null)
    const { error: failed } = await setDietChoices(householdId, diet.id, choicesInput(diet, toSave))
    if (failed) {
      setSaveError(failed.message)
      setSaving(false)
      return
    }
    // Se vuelve a leer lo guardado; si falla, el borrador ya es lo que hay en la base.
    const { data: fresh } = await fetchDiet(diet.id)
    markChoicesConfirmed(diet.id)
    setConfirmed(true)
    const next = fresh ? draftFromDiet(fresh) : toSave
    if (fresh) setDiet(fresh)
    setBase(next)
    setDraft(next)
    setProposed(false)
    setSaving(false)
    setSaved(true)
  }

  // Una vez guardado, ya no es una propuesta: se quitan las etiquetas y el resumen.
  const match = confirmed ? null : data.start.match
  const planSlots = confirmed ? undefined : data.start.planSlots
  return { diet, draft, error, saveError, saving, saved, proposed, blocker, rootRef, statusRef, match, planSlots, base, edit, save }
}
