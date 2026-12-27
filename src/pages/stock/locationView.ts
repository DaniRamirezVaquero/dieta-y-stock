import { Package, Refrigerator, Snowflake, type LucideIcon } from 'lucide-react'
import type { StorageLocation } from '@/lib/catalogLabels'

export const LOCATION_ICON: Record<StorageLocation, LucideIcon> = { fridge: Refrigerator, freezer: Snowflake, pantry: Package }

// Cuando todo está en el mismo sitio, la ficha del alimento lo dice con una frase.
export const IN_LOCATION: Record<StorageLocation, string> = {
  fridge: 'En la nevera',
  freezer: 'En el congelador',
  pantry: 'En la despensa',
}

// Orden de los sitios en la ficha del alimento: sus apartados, la frase de dónde está y «Mover a».
export const FOOD_LOCATION_ORDER: StorageLocation[] = ['fridge', 'pantry', 'freezer']

const PLACE: Record<StorageLocation, string> = { fridge: 'nevera', pantry: 'despensa', freezer: 'congelador' }
const ARTICLE: Record<StorageLocation, string> = { fridge: 'la', pantry: 'la', freezer: 'el' }

const joined = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : (parts[0] ?? ''))

// «En la nevera» si todo está en un sitio; si no, «En nevera y congelador».
export function whereText(locations: StorageLocation[]): string {
  return locations.length === 1 ? IN_LOCATION[locations[0]] : `En ${joined(locations.map((where) => PLACE[where]))}`
}

// «de la nevera y la despensa», «del congelador».
export function fromText(locations: StorageLocation[]): string {
  const text = `de ${joined(locations.map((where) => `${ARTICLE[where]} ${PLACE[where]}`))}`
  return text.replace(/^de el /, 'del ')
}
