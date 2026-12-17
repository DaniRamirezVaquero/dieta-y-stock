import { createContext } from 'react'
import type { Catalog } from '@/lib/dietImport'
import type { DietFile } from '@/lib/dietSchema'

export type AutoImportState =
  | { phase: 'idle' }
  | { phase: 'reading' } // extrayendo el texto o esperando el índice
  | { phase: 'working'; done: number; total: number; waiting: boolean }
  | { phase: 'ready'; file: DietFile; json: string } // unida y válida, esperando a que se abra la revisión
  | { phase: 'failed'; message: string; partialJson: string | null }

export type AutoImportValue = {
  state: AutoImportState
  // Ignora la llamada si ya hay una importación en marcha.
  start: (file: File, catalog: Catalog) => void
  cancel: () => void
  // Vuelve a idle tras pasar el resultado o el error a la página.
  consume: () => void
}

export const AutoImportContext = createContext<AutoImportValue | null>(null)
