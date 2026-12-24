import { CalendarDays, ClipboardList, Images, TrendingDown, Utensils, type LucideIcon } from 'lucide-react'
import type { ReaderAccess } from '@/lib/reader'
import type { ReaderReport } from '@/lib/readerReport'
import type { ReaderPhotosState } from './useReaderPhotos'

// Los cinco apartados, los mismos en todos los tamaños. En la dirección (`?ver=`) para que «atrás» funcione.
export type ReaderTab = 'resumen' | 'dias' | 'evolucion' | 'fotos' | 'dieta'
export const READER_TABS: ReadonlyArray<{ id: ReaderTab; label: string; icon: LucideIcon }> = [
  { id: 'resumen', label: 'Resumen', icon: ClipboardList },
  { id: 'dias', label: 'Días', icon: CalendarDays },
  { id: 'evolucion', label: 'Evolución', icon: TrendingDown },
  { id: 'fotos', label: 'Fotos', icon: Images },
  { id: 'dieta', label: 'Dieta', icon: Utensils },
]
export const isReaderTab = (value: string | null): value is ReaderTab => READER_TABS.some((tab) => tab.id === value)

// Lo que reciben las tres vistas (móvil, tablet y escritorio).
export type ReaderViewProps = {
  report: ReaderReport
  access: ReaderAccess
  // Con qué cuenta ha entrado.
  tab: ReaderTab
  // Con `day`, abre ese apartado en ese día.
  onTab: (tab: ReaderTab, day?: string) => void
  // El día abierto (YYYY-MM-DD), en la dirección (`?dia=`); null = ninguno.
  day: string | null
  // Cambia la dieta que se ve en detalle ('' = el periodo por defecto).
  onScope: (scope: string) => void
  onDay: (day: string | null) => void
  photos: ReaderPhotosState
  onSignOut: () => void
}
