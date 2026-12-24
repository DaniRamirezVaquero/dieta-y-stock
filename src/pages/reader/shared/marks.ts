import { Ban, Check, CircleDashed, CirclePlus, MapPin, Minus, PartyPopper, Shuffle, type LucideIcon } from 'lucide-react'
import type { MarkState } from '@/lib/readerView'

// Cómo se pinta cada estado en la matriz, la línea temporal, las listas y las leyendas. Nunca solo con color: lo que no
// fue según el plan lleva siempre su icono.
export type Mark = {
  // Fondo de una celda de la matriz.
  cell: string
  // Fondo y color del icono junto a un texto.
  chip: string
  icon: LucideIcon
  // En la matriz, «según el plan» va sin icono para que destaque el resto.
  showIconInCell: boolean
}
const OFF = 'bg-warning-soft text-warning-foreground'
export const MARKS: Record<MarkState, Mark> = {
  plan: { cell: 'bg-primary/40', chip: 'bg-primary/15 text-foreground', icon: Check, showIconInCell: false },
  changed: { cell: OFF, chip: OFF, icon: Shuffle, showIconInCell: true },
  out: { cell: OFF, chip: OFF, icon: MapPin, showIconInCell: true },
  skipped: { cell: OFF, chip: OFF, icon: Ban, showIconInCell: true },
  extra: { cell: OFF, chip: OFF, icon: CirclePlus, showIconInCell: true },
  free: { cell: 'bg-secondary text-foreground', chip: 'bg-secondary text-foreground', icon: PartyPopper, showIconInCell: true },
  unrecorded: { cell: 'inset-ring-[1.5px] inset-ring-field-border text-muted-foreground', chip: 'bg-secondary text-muted-foreground', icon: CircleDashed, showIconInCell: false },
  none: { cell: 'text-muted-foreground', chip: 'bg-secondary text-muted-foreground', icon: Minus, showIconInCell: true },
}
