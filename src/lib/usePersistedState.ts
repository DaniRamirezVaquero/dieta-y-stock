import { useEffect, useRef, useState } from 'react'

// Estado de interfaz que sobrevive a salir de la pantalla y volver (en la misma pestaña): solo ids, enums, booleanos y
// búsquedas cortas, nunca secretos ni datos personales. Sin almacenamiento (modo privado, cuota) funciona como useState.
// `storage: 'local'`: además sobrevive a cerrar la app (preferencias que se eligen una vez).
type Options<T> = { parse?: (raw: unknown) => T | undefined; storage?: 'local' | 'session' }
type StorageKind = NonNullable<Options<unknown>['storage']>

const storageOf = (kind: StorageKind): Storage => (kind === 'local' ? localStorage : sessionStorage)

const PREFIX = 'app:'
// Lo guardado: undefined si no hay nada o no se puede leer el almacenamiento.
function readStored(kind: StorageKind, storageKey: string): string | undefined {
  try {
    return storageOf(kind).getItem(storageKey) ?? undefined
  } catch {
    return undefined
  }
}

function writeStored(kind: StorageKind, storageKey: string, value: string | null) {
  try {
    if (value === null) storageOf(kind).removeItem(storageKey)
    else storageOf(kind).setItem(storageKey, value)
  } catch {
    // Sin almacenamiento: se pierde al salir, nada más.
  }
}

function initialValue<T>(kind: StorageKind, storageKey: string, initial: T, parse: Options<T>['parse']): T {
  const stored = readStored(kind, storageKey)
  if (stored === undefined) return initial
  let raw: unknown
  try {
    raw = JSON.parse(stored)
  } catch {
    // Corrupto (otra versión, editado a mano): se descarta.
    writeStored(kind, storageKey, null)
    return initial
  }
  if (!parse) return raw as T
  const parsed = parse(raw)
  if (parsed === undefined) writeStored(kind, storageKey, null)
  return parsed === undefined ? initial : parsed
}

export function usePersistedState<T>(
  key: string,
  initial: T,
  options?: Options<T>,
): [T, (value: T | ((prev: T) => T)) => void] {
  const storageKey = `${PREFIX}${key}`
  const kind = options?.storage ?? 'session'
  const [value, setValue] = useState<T>(() => initialValue(kind, storageKey, initial, options?.parse))
  // Lo leído no se vuelve a escribir: solo lo que cambia la persona.
  const mounted = useRef(false)

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true
      return
    }
    writeStored(kind, storageKey, JSON.stringify(value))
  }, [kind, storageKey, value])

  return [value, setValue]
}

// Validadores para `parse`: lo leído puede venir de otra versión de la app o estar tocado a mano.
export const asBoolean = (raw: unknown): boolean | undefined => (typeof raw === 'boolean' ? raw : undefined)

export const oneOf =
  <T extends string>(values: readonly T[]) =>
  (raw: unknown): T | undefined =>
    values.find((value) => value === raw)

export const listOf =
  <T>(isItem: (raw: unknown) => raw is T) =>
  (raw: unknown): T[] | undefined =>
    Array.isArray(raw) && raw.every(isItem) ? raw : undefined

export const isString = (raw: unknown): raw is string => typeof raw === 'string'
export const isNumber = (raw: unknown): raw is number => typeof raw === 'number' && Number.isFinite(raw)
