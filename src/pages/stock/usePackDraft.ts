import { useState } from 'react'
import { draftFromProposal, type DraftPack } from '@/lib/packDraft'
import type { ProposedPack } from '@/lib/packProposal'

type Edit = { signature: string; drafts: DraftPack[] }

export type PackDraftState = {
  // Los paquetes de `id`: lo editado, o la propuesta si no se ha tocado o la propuesta ha cambiado.
  draftsOf: (id: string) => DraftPack[]
  setDrafts: (id: string, next: DraftPack[]) => void
}

// Borradores de paquetes por clave (una por alimento en «Dónde guardar»; una sola en «Añadir al stock»). Si cambia la
// propuesta de una clave (otra cantidad, otra ubicación), lo editado se descarta y vuelve a salir la propuesta nueva.
export function usePackDraft(proposals: Readonly<Record<string, ProposedPack[]>>): PackDraftState {
  const [edits, setEdits] = useState<Record<string, Edit>>({})
  const signatureOf = (id: string): string => JSON.stringify(proposals[id] ?? [])

  const draftsOf = (id: string): DraftPack[] => {
    const edit = edits[id]
    return edit && edit.signature === signatureOf(id) ? edit.drafts : draftFromProposal(proposals[id] ?? [])
  }
  const setDrafts = (id: string, next: DraftPack[]) => setEdits((now) => ({ ...now, [id]: { signature: signatureOf(id), drafts: next } }))
  return { draftsOf, setDrafts }
}
