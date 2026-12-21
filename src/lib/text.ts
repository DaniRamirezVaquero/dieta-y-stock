import { formatQuarter } from '@/lib/fractions'
import { formatNumber } from '@/lib/nutrition'

export function normalizeSearch(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
}

// Todas las palabras de la búsqueda deben aparecer en el nombre; búsqueda vacía → todo.
export function matchesQuery(name: string, query: string): boolean {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean)
  const target = normalizeSearch(name)
  return words.every((word) => target.includes(word))
}

// «PECHUGA POLLO» → «Pechuga pollo»: la descripción en mayúsculas del ticket como nombre de alimento.
export function sentenceCase(text: string): string {
  return capitalizeFirst(text.trim().toLowerCase())
}

// «mini bocadillo» → «Mini bocadillo»; el resto no se toca.
export function capitalizeFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const SHORT_UNIT_MAX_LENGTH = 2

// «1 lata», «2 latas», «2 ud», «3 cucharadas», «2 filetes»: las abreviaturas (≤ 2 letras) no cambian.
// Con un complemento solo se pluraliza el núcleo, lo de antes de « de …» o de una cifra:
// «bandeja de 520 g» → «bandejas de 520 g», «pack de 6 latas» → «packs de 6 latas», «diente de ajo» → «dientes de ajo».
const HEAD_AND_COMPLEMENT = /^(.+?)(\s+(?:de\s|\d).*)$/i

function pluralizeName(name: string): string {
  // Lo que ya acaba en -s o -x se queda igual («nuggets»).
  if (/[sx]$/i.test(name)) return name
  // Lo que acaba en cifra es un nombre de formato («Pack-3»), no una palabra: no se toca.
  if (/\d$/.test(name)) return name
  // «ración» → «raciones» (la -ión pierde el acento).
  if (/ión$/i.test(name)) return name.replace(/ión$/i, 'iones')
  // Y los préstamos acabados en c o k, como se dicen: «briks», «packs».
  return /[aeiouáéíóúck]$/i.test(name) ? `${name}s` : `${name}es`
}

// «½», «1½» o, si no es múltiplo de ¼, el número tal cual.
const countText = (count: number): string => formatQuarter(count) ?? formatNumber(count)

// ¼, ½, ¾ y 1 son singular; cualquier otro decimal («0,3 latas») y el 0 siguen en plural.
const isSingular = (count: number): boolean => count === 1 || (count > 0 && count < 1 && formatQuarter(count) !== null)

// «½ aguacate», «1 aguacate», «1½ plátanos».
// Las unidades de casa se guardan con la primera en mayúscula («Bandeja»): dentro de una frase van en minúscula.
// Se respeta lo que parece un nombre propio (con mayúsculas dentro, guiones o cifras: «Coca-Cola», «Pack-3»).
const CAPITALIZED_WORD = /^(\p{Lu})(\p{Ll}+)(?=$|\s)/u

function lowerFirst(name: string): string {
  return name.replace(CAPITALIZED_WORD, (_, first: string, rest: string) => `${first.toLowerCase()}${rest}`)
}

export function pluralizeUnit(count: number, unit: string): string {
  const name = lowerFirst(unit.trim())
  const shown = countText(count)
  if (isSingular(count)) return `${shown} ${name}`
  const parts = HEAD_AND_COMPLEMENT.exec(name)
  if (parts) return `${shown} ${pluralizeName(parts[1])}${parts[2]}`
  const word = name.length <= SHORT_UNIT_MAX_LENGTH ? name : pluralizeName(name)
  return `${shown} ${word}`
}

// Una cantidad tal como se enseña, con sus gramos equivalentes aparte (mejora 129, revisada el
// 21-12-2026): se ve solo la unidad casera («1½ puñados») y los gramos («45 g») quedan ocultos hasta
// tocarla, para no enseñar las dos cifras a la vez. Sin unidad, el texto ya va en gramos y no hay
// equivalencia que consultar; sin gramos definidos tampoco (nada inventado).
export type ShownQuantity = { text: string; gramsText: string | null }

export function shownQuantity(amount: number, unitName: string | null, grams: number | null): ShownQuantity {
  const name = unitName?.trim().toLocaleLowerCase('es')
  if (!name || name === 'g' || name === 'gramos') return { text: `${formatNumber(grams ?? amount)} g`, gramsText: null }
  return {
    text: pluralizeUnit(amount, unitName as string),
    gramsText: grams === null ? null : `${formatNumber(grams)} g`,
  }
}
