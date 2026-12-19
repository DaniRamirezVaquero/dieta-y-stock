import type { StoreKind } from '@/lib/catalogLabels'

// La última tienda que se eligió al añadir algo a la lista, en este móvil (preferencia de uso, no dato de la casa).
const KEY = 'compra.ultimaTienda'
const STORES: readonly StoreKind[] = ['greengrocer', 'butcher', 'mercadona', 'other']

export type StoreStorage = Pick<Storage, 'getItem' | 'setItem'>

// `allowed` recorta a las tiendas que ofrece esa pantalla («Otra cosa de casa»: solo Mercadona y Otra); si la última no
// vale ahí, `fallback`.
export function readLastStore(allowed: readonly StoreKind[], fallback: StoreKind, storage: StoreStorage = localStorage): StoreKind {
  try {
    const stored = storage.getItem(KEY)
    const store = STORES.find((candidate) => candidate === stored)
    return store && allowed.includes(store) ? store : fallback
  } catch {
    return fallback
  }
}

export function rememberStore(store: StoreKind, storage: StoreStorage = localStorage): void {
  try {
    storage.setItem(KEY, store)
  } catch {
    // Sin almacenamiento (modo privado): simplemente no se recuerda.
  }
}
