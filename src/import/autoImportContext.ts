import { createContext } from 'react'
import type { Catalog } from '@/lib/dietImport'
import type { FailureKind, Phase } from '@/lib/dietImportProgress'
import type { DietFile } from '@/lib/dietSchema'

// Lo que la persona ve de una importación en marcha: qué archivo, desde cuándo y en qué fase va.
export type ImportProgress = {
  fileName?: string
  // Marca de tiempo (ms) del arranque, para el tiempo transcurrido.
  startedAt?: number
  phases?: Phase[]
}

export type AutoImportState =
  | ({ phase: 'idle' })
  | ({ phase: 'reading' } & ImportProgress) // extrayendo el texto o esperando el índice
  | ({ phase: 'working'; done: number; total: number; waiting: boolean } & ImportProgress)
  | ({ phase: 'ready'; file: DietFile; json: string } & ImportProgress) // unida y válida, esperando a que se abra la revisión
  | ({
      phase: 'failed'
      message: string
      partialJson: string | null
      // Sin indicar vale como `transient`.
      kind?: FailureKind
      // Hay trozos buenos guardados y se puede pedir solo lo que falta.
      canResume?: boolean
      // El archivo sigue en memoria: se puede repetir sin volver a elegirlo.
      canRetrySame?: boolean
    } & ImportProgress)

export type AutoImportValue = {
  state: AutoImportState
  // Ignora la llamada si ya hay una importación en marcha.
  start: (file: File, catalog: Catalog) => void
  // Cancela y descarta lo avanzado: la pantalla pregunta antes.
  cancel: () => void
  // Vuelve a idle tras pasar el resultado o el error a la página.
  consume: () => void
  // Tras un fallo: pide solo los trozos que faltan, conservando los buenos.
  resume: () => void
  // Tras un fallo que no es del archivo: empieza de nuevo con el mismo archivo.
  retrySame: () => void
}

export const AutoImportContext = createContext<AutoImportValue | null>(null)
