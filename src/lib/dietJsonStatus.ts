// Estado del JSON de la dieta mientras se pega o se sube: vacío, cortado (falta el final), inválido o válido.
// Es lógica pura: PasteStep solo lo pinta.
import { parseDietText, type DietFile } from '@/lib/dietSchema'
import { normalizeSearch } from '@/lib/text'

const BYTES_PER_KB = 1024

export type JsonSize = { chars: number; kb: number }
export type JsonStatus =
  | { kind: 'empty'; size: JsonSize }
  | { kind: 'truncated'; size: JsonSize }
  | { kind: 'invalid'; size: JsonSize; errors: string[] }
  | { kind: 'valid'; size: JsonSize; file: DietFile; weeks: number; dishes: number }

export const TRUNCATED_MESSAGE = 'Parece que falta el final del JSON: pégalo entero o sube el archivo.'

export function jsonSize(text: string): JsonSize {
  const bytes = new TextEncoder().encode(text).length
  return { chars: text.length, kb: bytes === 0 ? 0 : Math.max(1, Math.round(bytes / BYTES_PER_KB)) }
}

// Un JSON cortado se queda con una cadena, un objeto o una lista sin cerrar, o acaba en una coma o en dos puntos.
// Se recorre el texto (sin las vallas de la IA) mirando comillas y llaves: no hace falta entenderlo, solo ver si cierra.
export function looksTruncated(raw: string): boolean {
  const unfenced = raw.replace(/```(?:json)?/gi, '')
  const start = unfenced.indexOf('{')
  if (start === -1) return false
  const stack: string[] = []
  let inString = false
  let escaped = false
  let last = ''
  for (let index = start; index < unfenced.length; index++) {
    const char = unfenced[index]
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') inString = true
    else if (char === '{' || char === '[') stack.push(char)
    else if (char === '}' || char === ']') {
      stack.pop()
      // Cerró el objeto de fuera: lo que venga después ya no es el JSON.
      if (stack.length === 0) return false
    }
    if (!/\s/.test(char)) last = char
  }
  return inString || stack.length > 0 || last === ',' || last === ':'
}

// Platos distintos que nombra la dieta (en sus comidas y alternativas), sin distinguir mayúsculas ni acentos.
function countDishes(file: DietFile): number {
  const names = new Set<string>()
  const add = (name: string | null | undefined) => {
    if (name) names.add(normalizeSearch(name))
  }
  for (const slot of file.comidas) {
    for (const option of slot.opciones) {
      for (const item of option.elementos) {
        add(item.plato)
        item.alternativas.forEach((alternative) => add(alternative.plato))
      }
    }
  }
  return names.size
}

export function inspectDietJson(text: string): JsonStatus {
  const size = jsonSize(text)
  if (text.trim() === '') return { kind: 'empty', size }
  const parsed = parseDietText(text)
  if (parsed.ok) {
    return { kind: 'valid', size, file: parsed.file, weeks: parsed.file.semanas, dishes: countDishes(parsed.file) }
  }
  if (looksTruncated(text)) return { kind: 'truncated', size }
  return { kind: 'invalid', size, errors: parsed.errors }
}

