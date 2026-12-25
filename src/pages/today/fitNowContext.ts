import { createContext } from 'react'
import type { FitNowData } from '@/lib/fitNowData'
import type { Proposal } from '@/lib/fitNow'
import type { DayPerson } from './useDayPortions'

export type FitNowState =
  | { status: 'idle' | 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; data: FitNowData }

export type FitNowApi = {
  // El «Hoy» de la app: solo ahí hay propuestas.
  today: string
  userId: string | null
  state: FitNowState
  // Pide lo que sobra (se carga solo cuando hace falta).
  request: () => void
  retry: () => void
  open: (userId: string) => void
  // Apunta la propuesta como comida puntual y la confirma; `true` si quedó apuntada.
  accept: (person: DayPerson, proposal: Proposal) => Promise<boolean>
  busy: boolean
  error: string | null
}

// Sin proveedor (otras pantallas, pruebas sueltas) «Hoy» se comporta como antes.
export const FitNowContext = createContext<FitNowApi | null>(null)
