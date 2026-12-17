import { Package, Refrigerator, Snowflake, type LucideIcon } from 'lucide-react'
import type { StorageLocation } from '@/lib/catalogLabels'

export const LOCATION_ICON: Record<StorageLocation, LucideIcon> = { fridge: Refrigerator, freezer: Snowflake, pantry: Package }

// Cuando todo está en el mismo sitio, la ficha del alimento lo dice con una frase.
export const IN_LOCATION: Record<StorageLocation, string> = {
  fridge: 'En la nevera',
  freezer: 'En el congelador',
  pantry: 'En la despensa',
}
