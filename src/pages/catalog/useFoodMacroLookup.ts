import { useEffect, useRef, useState } from 'react'
import { foodKey } from '@/lib/foodNames'
import { isBlankMacros } from '@/lib/foodData'
import { isClearMatch, lookupFoodMacros, type FoodCandidate } from '@/lib/foodSearch'
import type { FoodDraft } from '@/lib/foods'
import { formatNumber } from '@/lib/nutrition'

const DEBOUNCE_MS = 800
const MIN_NAME_LENGTH = 3
const MAX_CHOICES = 3
// El «buscando» solo sale si tarda: una búsqueda rápida no hace parpadear el aviso ni mueve los campos.
const SPINNER_DELAY_MS = 300

export type LookupState =
  | { kind: 'idle' }
  | { kind: 'searching' }
  | { kind: 'applied'; candidate: FoodCandidate }
  | { kind: 'choose'; candidates: FoodCandidate[] }
  // Sin resultados para ese nombre, o el servicio falló: se dice, no se calla.
  | { kind: 'none'; name: string }
  | { kind: 'failed' }
  // El nombre cambió y no hay resultado para el nuevo: los macros son del nombre anterior.
  | { kind: 'stale'; from: string }

// `declined`: la búsqueda ya no va a rellenar nada para este nombre (lo descartó la persona o lo escrito a mano la superó);
// hacia fuera se ve como `idle`.
type Stored = { key: string; state: LookupState | { kind: 'declined' } }
type Change = Partial<FoodDraft>
// Lo que había antes de rellenar, para «Deshacer».
type Undo = { values: Change; proposal: Change | null; proposedFor: string | null }

const macrosPatch = (candidate: FoodCandidate): Change => ({
  kcal: formatNumber(candidate.macros.kcal),
  protein: formatNumber(candidate.macros.protein),
  carbs: formatNumber(candidate.macros.carbs),
  fat: formatNumber(candidate.macros.fat),
})

// Los macros siguen siendo exactamente los que propuso la búsqueda: nadie los ha tocado.
const isUntouched = (draft: FoodDraft, proposal: Change | null): boolean =>
  proposal !== null && draft.kcal === proposal.kcal && draft.protein === proposal.protein && draft.carbs === proposal.carbs && draft.fat === proposal.fat

// Un alimento nuevo, con nombre, sin macros escritos (o con los que propuso esta misma búsqueda y nadie ha tocado) y sin
// producto de Mercadona (ese flujo trae los suyos).
function eligibleKey(draft: FoodDraft, proposal: Change | null): string | null {
  if (draft.id !== undefined || draft.mercadonaProduct !== null) return null
  if (draft.name.trim().length < MIN_NAME_LENGTH || !(isBlankMacros(draft) || isUntouched(draft, proposal))) return null
  return foodKey(draft.name)
}

// Propone los macros por 100 g en cuanto se escribe el nombre de un alimento nuevo: USDA y Open Food Facts por nombre.
// Rellena solo si el resultado es claro (si no, ofrece elegir) y nunca pisa lo que la persona escriba mientras tanto.
// `enabled` en falso (paso de búsqueda por nombre, aún sin ficha) la deja quieta.
export function useFoodMacroLookup(draft: FoodDraft, onChange: (change: Change) => void, enabled = true) {
  const [stored, setStored] = useState<Stored | null>(null)
  // Lo último que rellenó la búsqueda y para qué nombre: si el nombre cambia y nadie lo ha tocado, se busca de nuevo.
  const [proposal, setProposal] = useState<Change | null>(null)
  const [proposedFor, setProposedFor] = useState<string | null>(null)
  const latest = useRef({ draft, onChange, proposal, proposedFor })
  const attempted = useRef(new Set<string>())
  const undoRef = useRef<Undo | null>(null)
  useEffect(() => {
    latest.current = { draft, onChange, proposal, proposedFor }
  })

  function remember(patch: Change, name: string) {
    const { draft: current, proposal: before, proposedFor: namedBefore } = latest.current
    undoRef.current = {
      values: { kcal: current.kcal, protein: current.protein, carbs: current.carbs, fat: current.fat },
      proposal: before,
      proposedFor: namedBefore,
    }
    setProposal(patch)
    setProposedFor(name)
    latest.current.onChange(patch)
  }

  const key = enabled ? eligibleKey(draft, proposal) : null
  useEffect(() => {
    if (key === null || attempted.current.has(key)) return
    const timer = setTimeout(async () => {
      const current = latest.current.draft
      if (eligibleKey(current, latest.current.proposal) !== key) return
      attempted.current.add(key)
      const spinner = setTimeout(() => setStored({ key, state: { kind: 'searching' } }), SPINNER_DELAY_MS)
      const { data, error } = await lookupFoodMacros(current.name)
      clearTimeout(spinner)
      // Si mientras tanto se renombró o se escribió algún macro, el resultado ya no vale.
      const now = latest.current
      if (eligibleKey(now.draft, now.proposal) !== key) return setStored({ key, state: { kind: 'declined' } })
      if (error) return setStored({ key, state: { kind: 'failed' } })
      const best = data?.[0]
      if (!data || !best) {
        // Sin resultado para el nombre nuevo no se vacía nada: se dice de qué nombre eran los macros.
        const from = isUntouched(now.draft, now.proposal) ? now.proposedFor : null
        return setStored({ key, state: from ? { kind: 'stale', from } : { kind: 'none', name: now.draft.name.trim() } })
      }
      if (isClearMatch(now.draft.name, best)) {
        remember(macrosPatch(best), now.draft.name.trim())
        setStored({ key, state: { kind: 'applied', candidate: best } })
      } else {
        setStored({ key, state: { kind: 'choose', candidates: data.slice(0, MAX_CHOICES) } })
      }
    }, DEBOUNCE_MS)
    return () => clearTimeout(timer)
    // `remember` solo usa refs y setters estables.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const currentKey = foodKey(draft.name)
  const inner = stored && stored.key === currentKey ? stored.state : ({ kind: 'idle' } as const)
  const state: LookupState = inner.kind === 'declined' ? { kind: 'idle' } : inner

  function choose(candidate: FoodCandidate) {
    remember(macrosPatch(candidate), draft.name.trim())
    setStored({ key: currentKey, state: { kind: 'applied', candidate } })
  }

  // Devuelve los macros a como estaban antes de la propuesta. No se vuelve a buscar con ese nombre.
  function undo() {
    const before = undoRef.current
    if (!before) return
    latest.current.onChange(before.values)
    setProposal(before.proposal)
    setProposedFor(before.proposedFor)
    undoRef.current = null
    setStored({ key: currentKey, state: { kind: 'declined' } })
  }

  // «Los escribo yo»: cierra la lista de elección sin rellenar.
  function dismiss() {
    setStored({ key: currentKey, state: { kind: 'declined' } })
  }

  // La búsqueda aún puede rellenar los macros de este alimento (no ha terminado sin aplicar nada ni queda fuera de su alcance).
  const settled = inner.kind === 'none' || inner.kind === 'failed' || inner.kind === 'stale' || inner.kind === 'declined'
  const applicable = enabled && draft.id === undefined && draft.mercadonaProduct === null
  const pending = applicable && !settled && !(state.kind === 'applied' && isBlankMacros(draft))

  return { state, choose, undo, dismiss, pending }
}
