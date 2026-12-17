import { Apple, Beef, Globe, Store, type LucideIcon } from 'lucide-react'
import type { StoreKind } from '@/lib/catalogLabels'

// Un icono por tienda.
export const STORE_ICON: Record<StoreKind, LucideIcon> = { greengrocer: Apple, butcher: Beef, mercadona: Store, other: Globe }
