import type { ReactNode } from 'react'
import type { ReaderTab, ReaderViewProps } from '../readerTabs'

// `onTab` con el día de destino: la dirección se escribe de una vez (dos escrituras seguidas se pisarían).
export type Go = (tab: ReaderTab, day?: string) => void
export type ScreenProps = Pick<ReaderViewProps, 'report'> & {
  go: Go
  // El selector de dieta, para la cabecera.
  scope: ReactNode
}
// Qué enseña la tarjeta de detalle: el día elegido o todo lo que se salió del plan.
export type DetailMode = 'day' | 'list'
