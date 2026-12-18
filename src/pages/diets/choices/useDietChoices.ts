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
import { fetchDiet, fetchLatestDrink, setDietChoices, type Diet } from '@/lib/diets'
import { fetchFoods, type Food } from '@/lib/foods'
import { fetchOwnOptions, type OwnOption } from '@/lib/ownOption'

const LOAD_ERROR = 'No hemos podido cargar la dieta. Vuelve a intentarlo en un momento.'
const GONE = 'Esta dieta ya no existe.'

// own: las opciones propias de la casa (si no cargan, no se dice nada de las que esperan).
export type ChoicesData = { diet: Diet; foods: Food[]; proposal: DrinkDraft | undefined; own: OwnOption[] }

export function useChoicesData(householdId: string | undefined, dietId: string | undefined) {
  const [data, setData] = useState<ChoicesData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!householdId || !dietId) return
    let ignore = false
    async function load(household: string, id: string) {
      const [diet, foods, own] = await Promise.all([fetchDiet(id), fetchFoods(household), fetchOwnOptions(household)])
      if (ignore) return
      if (diet.error || foods.error) return setLoadError(LOAD_ERROR)
      if (!diet.data) return setLoadError(GONE)
      // Si no se puede mirar la última dieta, la propuesta sale por el nombre de los alimentos.
      const latest = needsDrinkProposal(diet.data) ? (await fetchLatestDrink(household)).data : null
      if (ignore) return
      setData({ diet: diet.data, foods: foods.data, proposal: drinkProposal(diet.data, foods.data, latest), own: own.data ?? [] })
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
  const [base, setBase] = useState<ChoiceDraft>(() => draftFromDiet(data.diet, data.proposal))
  const [draft, setDraft] = useState(base)
  const [proposed, setProposed] = useState(data.proposal !== undefined)
  const [error, setError] = useState<DraftError | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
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
    const invalid = validateDraft(diet, draft)
    setError(invalid)
    if (invalid) return
    setSaving(true)
    setSaveError(null)
    const { error: failed } = await setDietChoices(householdId, diet.id, choicesInput(diet, draft))
    if (failed) {
      setSaveError(failed.message)
      setSaving(false)
      return
    }
    // Se vuelve a leer lo guardado; si falla, el borrador ya es lo que hay en la base.
    const { data: fresh } = await fetchDiet(diet.id)
    const next = fresh ? draftFromDiet(fresh) : draft
    if (fresh) setDiet(fresh)
    setBase(next)
    setDraft(next)
    setProposed(false)
    setSaving(false)
    setSaved(true)
  }

  return { diet, draft, error, saveError, saving, saved, proposed, blocker, rootRef, statusRef, edit, save }
}
