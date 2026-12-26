import { cn } from '@/lib/utils'
import type { SlideDirection } from './slideDirection'

// Animaciones compartidas (issue 109). Con «reducir movimiento» nada se desplaza: queda el fundido.

// El contenido nuevo entra desde el lado hacia el que se avanza.
export const slideIn = (direction: SlideDirection): string | undefined =>
  direction === null
    ? undefined
    : cn(
        'animate-in fade-in-0 duration-250 ease-enter',
        direction === 'forward' ? 'motion-safe:slide-in-from-right-6' : 'motion-safe:slide-in-from-left-6',
      )

// Fondo de una hoja inferior: se oscurece a la vez que la hoja sube.
export const SHEET_OVERLAY =
  'fixed inset-0 z-50 bg-scrim data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-300 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-200'

// La hoja: entra desde abajo y sale más rápido de lo que entra.
export const SHEET_MOTION =
  'ease-enter data-[state=open]:animate-in data-[state=open]:duration-300 data-[state=closed]:animate-out data-[state=closed]:duration-200 motion-safe:data-[state=open]:slide-in-from-bottom motion-safe:data-[state=closed]:slide-out-to-bottom motion-reduce:data-[state=open]:fade-in-0 motion-reduce:data-[state=closed]:fade-out-0'

// Desplazamiento pedido por la persona: suave, salvo con «reducir movimiento».
export const scrollBehavior = (): ScrollBehavior =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
