import { useState } from 'react'
import {
  draftFromProposal,
  fitTotal,
  MAX_TOTAL_G,
  setPack,
  spareGrams,
  spreadSpare,
  weekdayText,
  type DraftPack,
  type Trimmed,
} from '@/lib/packDraft'
import { formatNumber } from '@/lib/nutrition'
import type { ProposedPack } from '@/lib/packProposal'

type Snapshot = { total: number; drafts: DraftPack[]; trimmed: Trimmed }

// Lo que se acaba de hacer y se puede deshacer: recortar al bajar el total, o repartir el sobrante.
export type PackNote = { kind: 'trim' | 'spread'; text: string; before: Snapshot }

type Edit = Snapshot & { signature: string; note: PackNote | null; say: string }

export type PackView = {
  drafts: DraftPack[]
  total: number
  trimmed: Trimmed
  note: PackNote | null
  // Lo que anuncia la región `status`.
  say: string
}

export type PackActions = {
  // Devuelve true si se ha quedado en el tope.
  setPack: (key: string, grams: number) => boolean
  spread: () => void
  undo: () => void
}

export type PackDraftState = {
  // Los paquetes de `id`: lo editado o, sin tocar, la propuesta. `base` es lo comprado; `external`, el total que manda
  // desde fuera (el campo de cantidad de «Añadir al stock»).
  viewOf: (id: string, base: number, external?: number) => PackView
  actionsOf: (id: string, base: number, external?: number) => PackActions
  setTotal: (id: string, total: number, base: number) => void
  // Deshace el recorte o el reparto y devuelve el total que había.
  undo: (id: string) => number | null
  discard: (id: string) => void
}

const grams = (value: number): string => `${formatNumber(Math.round(value))} gramos`

function trimText(drafts: DraftPack[], trimmed: Trimmed): string {
  const cut = drafts.filter((draft) => draft.key in trimmed)
  return cut.length === 1
    ? `No llega para todo: se recorta el paquete del ${weekdayText(cut[0].proposal.mealDate)}.`
    : `No llega para todo: se recortan ${cut.length} paquetes, empezando por el último.`
}

// Borradores de paquetes por clave (una por alimento en «Dónde guardar»; una sola en «Añadir al stock»). Corregir el
// total no descarta lo editado (#287); si cambia lo que identifica la propuesta (`signatures`), sí.
export function usePackDraft(
  proposals: Readonly<Record<string, ProposedPack[]>>,
  signatures: Readonly<Record<string, ProposedPack[]>> = proposals,
): PackDraftState {
  const [edits, setEdits] = useState<Record<string, Edit>>({})
  const signatureOf = (id: string): string => JSON.stringify(signatures[id] ?? [])
  const editOf = (id: string): Edit | undefined => (edits[id]?.signature === signatureOf(id) ? edits[id] : undefined)
  const store = (id: string, next: Omit<Edit, 'signature'>) =>
    setEdits((now) => ({ ...now, [id]: { ...next, signature: signatureOf(id) } }))

  const viewOf = (id: string, base: number, external?: number): PackView => {
    const edit = editOf(id)
    const total = external ?? edit?.total ?? base
    const stored = edit?.drafts ?? draftFromProposal(proposals[id] ?? [])
    const fitted = fitTotal(stored, total)
    return { drafts: fitted.drafts, total, trimmed: { ...fitted.trimmed, ...edit?.trimmed }, note: edit?.note ?? null, say: edit?.say ?? '' }
  }

  const undo = (id: string): number | null => {
    const note = editOf(id)?.note
    if (!note) return null
    store(id, { ...note.before, note: null, say: 'Deshecho.' })
    return note.before.total
  }

  const actionsOf = (id: string, base: number, external?: number): PackActions => ({
    setPack: (key, want) => {
      const view = viewOf(id, base, external)
      const result = setPack(view.drafts, key, want, view.total)
      const pack = result.drafts.find((draft) => draft.key === key)
      if (!pack) return false
      const { [key]: _edited, ...trimmed } = view.trimmed
      store(id, {
        drafts: result.drafts,
        total: view.total,
        trimmed,
        note: null,
        say: `${weekdayText(pack.proposal.mealDate)}, ${grams(pack.grams)}. Sobrante, ${grams(spareGrams(result.drafts, view.total))}.`,
      })
      return result.capped
    },
    spread: () => {
      const view = viewOf(id, base, external)
      const spare = formatNumber(spareGrams(view.drafts, view.total))
      store(id, {
        drafts: spreadSpare(view.drafts, view.total),
        total: view.total,
        trimmed: view.trimmed,
        note: { kind: 'spread', text: `${spare} g repartidos entre los paquetes.`, before: view },
        say: `${spare} gramos repartidos.`,
      })
    },
    undo: () => void undo(id),
  })

  const setTotal = (id: string, next: number, base: number) => {
    const edit = editOf(id)
    const before: Snapshot = edit ?? { total: base, drafts: draftFromProposal(proposals[id] ?? []), trimmed: {} }
    const total = Math.max(0, Math.min(MAX_TOTAL_G, next))
    if (total === before.total) return
    const fitted = fitTotal(before.drafts, total)
    const cut = Object.keys(fitted.trimmed).length > 0
    const trimmed = { ...fitted.trimmed, ...before.trimmed }
    // Varios recortes seguidos se deshacen de una vez: se vuelve a antes del primero.
    const first = edit?.note?.kind === 'trim' ? edit.note.before : { total: before.total, drafts: before.drafts, trimmed: before.trimmed }
    store(id, {
      drafts: fitted.drafts,
      total,
      trimmed,
      note: cut ? { kind: 'trim', text: trimText(fitted.drafts, trimmed), before: first } : null,
      say: `Compra, ${grams(total)}. Sobrante, ${grams(spareGrams(fitted.drafts, total))}.`,
    })
  }

  const discard = (id: string) => setEdits(({ [id]: _gone, ...rest }) => rest)

  return { viewOf, actionsOf, setTotal, undo, discard }
}
