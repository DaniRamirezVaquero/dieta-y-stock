import type { MainKind } from '@/lib/mainKinds'
import { normalizeSearch } from '@/lib/text'

// Con qué silueta y color se dibuja un alimento en el plato (issue 365): por las palabras del nombre y, si no dicen
// nada, por su tipo de principal. No hay un dibujo por alimento: uno nuevo sale con la forma genérica.
export type FoodShapeKind = 'fillet' | 'chunks' | 'balls' | 'grain' | 'strips' | 'generic'
export type FoodTone = 'golden' | 'pink' | 'brown' | 'cream' | 'yellow' | 'green' | 'red' | 'neutral'

// Cada patrón casa al principio de una palabra. El orden importa: lo más concreto, antes.
const words = (list: string) => new RegExp(`\\b(?:${list})`)

// Se llaman como su ingrediente pero no se le parecen.
const NOT_ITS_INGREDIENT = words('tortita|clara|leche de|bebida|harina|salsa|aceite|vinagre|caldo|crema|pasta de')

const SHAPES: Array<[RegExp, FoodShapeKind]> = [
  [words('judias? verde|espagueti|tallarin|noodle|fideo|macarron|pasta'), 'strips'],
  [words('albondiga|picada|huevo'), 'balls'],
  [words('filete|pechuga|lomo|solomillo|merluza|salmon\\b|dorada|rosada|lenguado|pez espada|entrecot|secreto|hamburguesa|contramuslo|muslo'), 'fillet'],
  [words('patata|boniato|gamba|gambon|calamar|sepia|pulpo|noqui|alita|costilla|kebab'), 'chunks'],
  [words('arroz|quinoa|lenteja|garbanzo|guisante|alubia|avena|judia'), 'grain'],
]

const TONES: Array<[RegExp, FoodTone]> = [
  [words('judias? verde|guisante|brocoli|calabacin|espinaca|lechuga|acelga|pepino|aguacate|kiwi|manzana|esparrago|ensalada|verdura'), 'green'],
  [words('salmon|gamba|gambon|jamon cocido|pulpo'), 'pink'],
  [words('tomate|pimiento|sandia|fresa|remolacha'), 'red'],
  [words('arroz|merluza|rosada|lenguado|dorada|calamar|sepia|noqui|quinoa|avena|alubia|yogur|queso|pan\\b'), 'cream'],
  [words('patata|huevo|garbanzo|espagueti|tallarin|noodle|fideo|macarron|pasta|maiz|platano|pina'), 'yellow'],
  [words('ternera|albondiga|picada|hamburguesa|entrecot|secreto|solomillo|lenteja|lomo|kebab|costilla|judia|champinon|seta'), 'brown'],
  [words('pollo|pavo|pechuga|muslo|contramuslo|alita|boniato|zanahoria|calabaza'), 'golden'],
]

const BY_KIND: Partial<Record<MainKind, { shape: FoodShapeKind; tone: FoodTone }>> = {
  lean: { shape: 'fillet', tone: 'golden' },
  fatty: { shape: 'fillet', tone: 'brown' },
  bone_in: { shape: 'fillet', tone: 'golden' },
  tuber: { shape: 'chunks', tone: 'golden' },
  dry_carb: { shape: 'grain', tone: 'cream' },
  egg: { shape: 'balls', tone: 'yellow' },
}

export function foodShape(name: string, mainKind: MainKind | null): { shape: FoodShapeKind; tone: FoodTone } {
  const text = normalizeSearch(name)
  const byKind = mainKind === null ? undefined : BY_KIND[mainKind]
  if (NOT_ITS_INGREDIENT.test(text)) return { shape: 'generic', tone: 'neutral' }
  const shape = SHAPES.find(([pattern]) => pattern.test(text))?.[1]
  const tone = TONES.find(([pattern]) => pattern.test(text))?.[1]
  return { shape: shape ?? byKind?.shape ?? 'generic', tone: tone ?? byKind?.tone ?? 'neutral' }
}
