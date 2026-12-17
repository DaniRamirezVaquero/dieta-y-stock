import { foodKey } from '@/lib/foodNames'

// Genéricos de grupo (fase 24): lo que se compra «del grupo» cuando a la dieta le da igual cuál. Los crea la RPC
// `load_generic_foods`: nombres y unidades tienen que coincidir con la migración `generic_foods`.
export const GENERIC_FOODS = {
  fruit: 'Fruta',
  nuts: 'Frutos secos',
  seeds: 'Semillas',
  greens: 'Ensalada verde',
  frozenFruit: 'Fruta congelada',
  toastBread: 'Pan integral',
} as const

export type GenericGroup = keyof typeof GENERIC_FOODS

export const GENERIC_UNITS: Record<GenericGroup, { name: string; grams: number }> = {
  fruit: { name: 'pieza', grams: 150 },
  nuts: { name: 'puñado', grams: 25 },
  seeds: { name: 'cucharada', grams: 10 },
  greens: { name: 'ración', grams: 60 },
  frozenFruit: { name: 'puñado', grams: 80 },
  toastBread: { name: 'tostada', grams: 30 },
}

// Palabras que nombran el grupo entero, no un alimento: van siempre al genérico.
const GROUP_WORDS: Record<GenericGroup, string[]> = {
  fruit: ['fruta', 'fruta de temporada', 'fruta fresca', 'fruta variada', 'pieza de fruta', 'otra fruta'],
  nuts: ['frutos secos', 'fruto seco'],
  seeds: ['semillas'],
  greens: ['ensalada verde', 'ensalada', 'hojas verdes'],
  frozenFruit: ['fruta congelada'],
  toastBread: [],
}

// Alimentos concretos de cada grupo: solo van al genérico cuando la dieta deja elegir entre ellos.
const GROUP_MEMBERS: Record<GenericGroup, string[]> = {
  fruit: [
    'manzana', 'pera', 'kiwi', 'plátano', 'naranja', 'mandarina', 'melocotón', 'nectarina', 'melón', 'sandía', 'piña',
    'uva', 'fresa', 'ciruela', 'albaricoque', 'cereza', 'mango', 'papaya', 'caqui', 'granada', 'higo',
  ],
  nuts: ['nuez', 'almendra', 'avellana', 'anacardo', 'pistacho', 'cacahuete', 'nuez de macadamia'],
  seeds: ['chía', 'lino', 'sésamo', 'pipas de calabaza', 'pipas de girasol', 'semillas de chía', 'semillas de lino'],
  greens: ['lechuga', 'canónigos', 'rúcula', 'espinacas frescas', 'brotes tiernos', 'mezclum'],
  frozenFruit: ['frutos rojos congelados', 'frutos rojos', 'frutas del bosque'],
  toastBread: ['pan integral', 'pan de centeno', 'pan de molde integral', 'pan tostado', 'tostada'],
}

const GROUPS = Object.keys(GENERIC_FOODS) as GenericGroup[]

const indexOf = (names: Record<GenericGroup, string[]>) =>
  new Map(GROUPS.flatMap((group) => names[group].map((name) => [foodKey(name), group] as const)))

const WORD_INDEX = indexOf(GROUP_WORDS)
const MEMBER_INDEX = indexOf(GROUP_MEMBERS)

// A qué grupo pertenece un nombre (del grupo o de un alimento concreto); null = ninguno.
export function groupOf(name: string): GenericGroup | null {
  const key = foodKey(name)
  return WORD_INDEX.get(key) ?? MEMBER_INDEX.get(key) ?? null
}

// true solo para las palabras de grupo («fruta de temporada», «frutos secos»…), no para un alimento concreto.
export const isGroupWord = (name: string): boolean => WORD_INDEX.has(foodKey(name))

// El genérico de ese grupo en un catálogo; undefined = la casa no lo tiene.
export function genericFor<T extends { name: string }>(group: GenericGroup, foods: readonly T[]): T | undefined {
  const key = foodKey(GENERIC_FOODS[group])
  return foods.find((food) => foodKey(food.name) === key)
}
