import { Ban, CircleDashed, Clock, Feather, MapPin, Shuffle, Utensils, type LucideIcon } from 'lucide-react'
import type { MealLog } from '@/lib/mealLogs'

// Un icono por lo que se hizo con la comida: el mismo al elegirlo («Confirmar comida») y ya confirmada en «Hoy».
export const STATUS_ICON: Record<MealLog['status'], LucideIcon> = {
  eaten: Utensils,
  adjusted: Utensils,
  free: Utensils,
  other: Shuffle,
  away: MapPin,
  skipped: Ban,
  unrecorded: CircleDashed,
}

// Lo que dice el círculo de una persona en la tarjeta: lo que hizo o, sin registro, pendiente o aligerada/quitada.
export type StateKind = MealLog['status'] | 'pending' | 'light'

export const STATE_ICON: Record<StateKind, LucideIcon> = { ...STATUS_ICON, pending: Clock, light: Feather }
