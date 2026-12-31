import { useEffect, useRef, useState } from 'react'
import type { StorageLocation } from '@/lib/catalogLabels'
import type { AddedItem } from '@/lib/mealDetail'
import type { OtherItem } from '@/lib/mealOther'
import type { PersonState } from './PersonPanel'
import type { ScrapAnswer } from './useCulillos'

// Issue 327: recargar a mitad de confirmar no pierde lo que se ha cambiado. Vive en sessionStorage (la pestaña) y
// se borra al salir de la pantalla: al recargar React no desmonta nada, así que ahí es donde se queda.
export type ConfirmDraft = {
  states: Record<string, PersonState>
  edits: Record<string, string>
  savedLines: Record<string, number>
  savedByEye: Record<string, number>
  byEyeEdits: Record<string, string>
  finished: string[]
  alsoIds: string[]
  place: StorageLocation | null
  frozen: string[]
  thawed: string[]
  removed: string[]
  added: AddedItem[]
  addedTexts: Record<string, string>
  mainTexts: Record<string, string>
  mainSaved: Record<string, number>
  others: Record<string, OtherItem[]>
  otherTexts: Record<string, string>
  scraps: Array<[string, ScrapAnswer]>
}

// `payload`: lo que se habría mandado al abrir una edición sin tocar nada (issue 298).
type Stored = { draft: ConfirmDraft; payload: string | null }

const PREFIX = 'confirm-draft:'

function read(key: string): Stored | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(PREFIX + key) ?? 'null') as Partial<Stored> | null
    return value?.draft?.states ? (value as Stored) : null
  } catch {
    return null
  }
}

function write(key: string, value: Stored | null): void {
  try {
    if (value) sessionStorage.setItem(PREFIX + key, JSON.stringify(value))
    else sessionStorage.removeItem(PREFIX + key)
  } catch {
    // Sin almacenamiento (modo privado, cuota) se pierde al recargar, nada más.
  }
}

// Con `key` null (confirmar de un toque) no se lee ni se guarda nada.
export function useConfirmDraft(key: string | null) {
  const [restored] = useState(() => (key === null ? null : read(key)))
  // Lo que había al abrir sin borrador: mientras siga igual no hay nada que conservar.
  const pristine = useRef<string | null>(null)
  const done = useRef(false)
  const latest = useRef<{ json: string; value: Stored } | null>(null)

  useEffect(() => {
    if (key === null || done.current || !latest.current) return
    const { json, value } = latest.current
    write(key, json === pristine.current ? null : value)
  })
  useEffect(
    () => () => {
      if (key !== null) write(key, null)
    },
    [key],
  )

  return {
    restored: restored?.draft ?? null,
    payload: restored?.payload ?? null,
    // En cada pintado, con lo que hay escrito.
    keep: (draft: ConfirmDraft, payload: string | null) => {
      const json = JSON.stringify(draft)
      if (restored === null && pristine.current === null) pristine.current = json
      latest.current = { json, value: { draft, payload } }
    },
    // Ya guardada: no hay nada que recuperar.
    finish: () => {
      done.current = true
      if (key !== null) write(key, null)
    },
  }
}
