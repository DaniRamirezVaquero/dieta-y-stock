// Lo último que enseñó cada pantalla, ya calculado: al volver se pinta desde el primer instante y se actualiza por detrás.
// Se vacía con cada guardado y al cambiar de persona (`dataCache`), así que nunca enseña lo de antes de un cambio propio.
const MAX_AGE_MS = 30 * 60_000
const MAX_SCREENS = 40

const screens = new Map<string, { value: unknown; at: number }>()

export function recall<T>(key: string): T | null {
  const saved = screens.get(key)
  return saved && Date.now() - saved.at < MAX_AGE_MS ? (saved.value as T) : null
}

// `isCurrent` viene de `watchWrites`: si se ha guardado algo durante la carga, lo cargado no se recuerda.
export function remember(key: string, value: unknown, isCurrent: () => boolean): void {
  if (!isCurrent()) return
  screens.delete(key)
  screens.set(key, { value, at: Date.now() })
  if (screens.size > MAX_SCREENS) screens.delete(screens.keys().next().value!)
}

export const forgetScreens = (): void => screens.clear()
