import { foodShape, type FoodShapeKind, type FoodTone } from '@/lib/foodShape'
import type { MainKind } from '@/lib/mainKinds'

// Geometría de los platos de «Cómo repartirlo» (issue 365). Determinista: la semilla sale de la clave del alimento.
// Dentro de un alimento, el área dibujada de cada persona es proporcional a sus gramos: entre alimentos no se comparan.

export type Point = [number, number]
// `points` son los nodos del contorno (se suavizan al dibujar); centro y semiejes sirven para los detalles.
export type Piece = { points: Point[]; tension: number; cx: number; cy: number; rx: number; ry: number }
export type PlateFood = { key: string; shape: FoodShapeKind; tone: FoodTone; seed: number; pieces: Piece[] }
export type PlateInput = { key: string; name: string; mainKind: MainKind | null; grams: number[] }

export const PLATE = { width: 162, height: 166, center: 81, radius: 77, inner: 64 } as const
export const MAX_DRAWN = 4

type Region = { x: number; y: number; rx: number; ry: number }
const REGIONS: Region[][] = [
  [{ x: 0, y: 0, rx: 50, ry: 46 }],
  [{ x: 0, y: -25, rx: 50, ry: 28 }, { x: 0, y: 28, rx: 48, ry: 27 }],
  [{ x: 0, y: -28, rx: 46, ry: 26 }, { x: -27, y: 23, rx: 27, ry: 27 }, { x: 27, y: 23, rx: 27, ry: 27 }],
  [{ x: -25, y: -25, rx: 28, ry: 28 }, { x: 25, y: -25, rx: 28, ry: 28 }, { x: -25, y: 25, rx: 28, ry: 28 }, { x: 25, y: 25, rx: 28, ry: 28 }],
]

export function hashSeed(text: string): number {
  let hash = 2166136261
  for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619)
  return hash >>> 0
}

// Generador pseudoaleatorio con semilla (mulberry32): mismos números en cada render.
export function randomFrom(seed: number): (min?: number, max?: number) => number {
  let state = seed
  return (min = 0, max = 1) => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), state | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return min + (((value ^ (value >>> 14)) >>> 0) / 4294967296) * (max - min)
  }
}

// Puntos de control de la Bézier cúbica que une cada par de nodos (Catmull-Rom cerrada).
function segments(points: Point[], tension: number): Array<[Point, Point, Point, Point]> {
  const count = points.length
  return points.map((from, index) => {
    const before = points[(index + count - 1) % count]
    const to = points[(index + 1) % count]
    const after = points[(index + 2) % count]
    const first: Point = [from[0] + ((to[0] - before[0]) * tension) / 6, from[1] + ((to[1] - before[1]) * tension) / 6]
    const second: Point = [to[0] - ((after[0] - from[0]) * tension) / 6, to[1] - ((after[1] - from[1]) * tension) / 6]
    return [from, first, second, to]
  })
}

const round = (value: number) => Math.round(value * 10) / 10

export function smoothPath(points: Point[], tension = 1): string {
  const curves = segments(points, tension).map(([, a, b, to]) => `C${[...a, ...b, ...to].map(round).join(' ')}`)
  return `M${points[0].map(round).join(' ')}${curves.join('')}Z`
}

const SAMPLES = 10
// La curva que de verdad se dibuja, punto a punto.
export function samplePath(points: Point[], tension = 1): Point[] {
  return segments(points, tension).flatMap((curve) =>
    Array.from({ length: SAMPLES }, (_, step): Point => {
      const t = step / SAMPLES
      const u = 1 - t
      const at = (axis: 0 | 1) => u ** 3 * curve[0][axis] + 3 * u * u * t * curve[1][axis] + 3 * u * t * t * curve[2][axis] + t ** 3 * curve[3][axis]
      return [at(0), at(1)]
    }),
  )
}

export function curveArea(points: Point[], tension = 1): number {
  const path = samplePath(points, tension)
  return Math.abs(path.reduce((sum, [x, y], index) => sum + path.at(index - 1)![0] * y - x * path.at(index - 1)![1], 0)) / 2
}

export const pieceArea = (piece: Piece) => curveArea(piece.points, piece.tension)

// Contorno dentro del círculo de radio 1.
function normalized(points: Point[], tension: number): Point[] {
  const reach = Math.max(...samplePath(points, tension).map(([x, y]) => Math.hypot(x, y)))
  return points.map(([x, y]) => [x / reach, y / reach])
}

const turned = (points: Point[], degrees: number): Point[] => {
  const angle = (degrees * Math.PI) / 180
  return points.map(([x, y]) => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)])
}

// Un filete de longitud 100: ancho por un lado y en punta por el otro.
const FILLETS: Point[][] = [
  [[-50, 3], [-47, -16], [-30, -31], [-6, -32], [14, -23], [31, -19], [46, -10], [50, 3], [38, 13], [22, 15], [4, 26], [-18, 31], [-40, 21]],
  [[-47, -6], [-38, -24], [-16, -25], [2, -33], [26, -29], [40, -13], [49, 1], [41, 19], [22, 22], [6, 32], [-18, 26], [-30, 17], [-46, 13]],
]

// Una pieza en su sitio a tamaño completo: contorno en el círculo unidad, centro y semiejes.
type Slot = { x: number; y: number; rx: number; ry: number; contour: Point[]; tension: number }
type Rnd = ReturnType<typeof randomFrom>

// Hasta tres filetes: uno grande a la izquierda y dos menores a la derecha (en la región unidad).
const FILLET_SPOTS = [
  { u: -0.34, v: 0, a: 0.62, b: 0.94, turn: -8 },
  { u: 0.57, v: -0.4, a: 0.39, b: 0.5, turn: 62 },
  { u: 0.53, v: 0.48, a: 0.4, b: 0.46, turn: 10 },
]
const FILLET_ASPECT = 0.74

function filletSlots(region: Region, rnd: Rnd): Slot[] {
  return FILLET_SPOTS.map((spot, index) => {
    const base = FILLETS[index % 2].map(([x, y]): Point => [(x / 50) * rnd(0.96, 1.04), (y / 33) * rnd(0.95, 1.05)])
    const rx = spot.a * region.rx
    return {
      x: region.x + spot.u * region.rx,
      y: region.y + spot.v * region.ry,
      rx,
      ry: Math.min(spot.b * region.ry, rx * FILLET_ASPECT),
      contour: normalized(turned(base, spot.turn), 1),
      tension: 1,
    }
  })
}

const PIECE = { chunks: { radius: 9.5, most: 12, tension: 0.45 }, balls: { radius: 11.5, most: 7, tension: 1 } } as const

// Trozo de patata: cuatro o cinco caras con las esquinas redondeadas.
function chunkContour(rnd: Rnd): Point[] {
  const sides = rnd() < 0.35 ? 4 : 5
  const stretch = rnd(1, 1.3)
  const corners = Array.from({ length: sides }, (_, index): Point => {
    const angle = (index * 2 * Math.PI) / sides + rnd(-0.22, 0.22)
    const radius = rnd(0.92, 1.1)
    return [radius * Math.cos(angle) * stretch, (radius * Math.sin(angle)) / Math.sqrt(stretch)]
  })
  return corners.flatMap((corner, index): Point[] =>
    [corners[(index + sides - 1) % sides], corners[(index + 1) % sides]].map(([x, y]) => [corner[0] + (x - corner[0]) * 0.17, corner[1] + (y - corner[1]) * 0.17]),
  )
}

const ballContour = (rnd: Rnd): Point[] =>
  Array.from({ length: 10 }, (_, index): Point => {
    const radius = rnd(0.94, 1.03)
    return [radius * Math.cos((index * Math.PI) / 5), radius * Math.sin((index * Math.PI) / 5)]
  })

// Piezas en retícula al tresbolillo (no se pisan), de dentro afuera: con pocas quedan juntas.
function pieceSlots(shape: 'chunks' | 'balls', region: Region, rnd: Rnd): Slot[] {
  const { radius, most, tension } = PIECE[shape]
  const step = radius * 2 + 0.6
  const rowStep = (step * Math.sqrt(3)) / 2
  const reachX = region.rx - radius * 0.6
  const reachY = region.ry - radius * 0.6
  const distance = ([x, y]: Point) => (x / reachX) ** 2 + (y / reachY) ** 2
  // La retícula se prueba centrada en una pieza o entre dos filas; vale la que más piezas mete.
  const grids = [[0, 0], [step / 2, 0], [0, rowStep / 2], [step / 2, rowStep / 2]].map(([dx, dy]) => {
    const spots: Point[] = []
    for (let row = -5; row <= 5; row++)
      for (let column = -5; column <= 5; column++) {
        const spot: Point = [column * step + (Math.abs(row) % 2) * (step / 2) + dx, row * rowStep + dy]
        if (distance(spot) <= 1) spots.push(spot)
      }
    return spots.sort((a, b) => distance(a) - distance(b))
  })
  const spots = grids.reduce((best, grid) => (grid.length > best.length ? grid : best))
  return (spots.length > 0 ? spots : [[0, 0] as Point]).slice(0, most).map(([x, y]) => {
    const size = radius * rnd(0.9, 1)
    const contour = shape === 'chunks' ? chunkContour(rnd) : ballContour(rnd)
    return { x: region.x + x, y: region.y + y, rx: size, ry: size, contour: normalized(turned(contour, rnd(0, 360)), tension), tension }
  })
}

// Grano, tiras y lo genérico: un solo montón de borde irregular.
function moundSlots(region: Region, rnd: Rnd): Slot[] {
  const contour = Array.from({ length: 14 }, (_, index): Point => {
    const radius = rnd(0.9, 1.04)
    return [radius * Math.cos((index * Math.PI) / 7), radius * Math.sin((index * Math.PI) / 7)]
  })
  return [{ x: region.x, y: region.y, rx: region.rx * 0.93, ry: region.ry * 0.93, contour: normalized(contour, 1), tension: 1 }]
}

function slotsFor(shape: FoodShapeKind, region: Region, rnd: Rnd): Slot[] {
  if (shape === 'fillet') return filletSlots(region, rnd)
  if (shape === 'chunks' || shape === 'balls') return pieceSlots(shape, region, rnd)
  return moundSlots(region, rnd)
}

const place = (slot: Slot, x: number, y: number, scale: number): Piece => {
  const [cx, cy, rx, ry] = [PLATE.center + x, PLATE.center + y, slot.rx * scale, slot.ry * scale]
  return { points: slot.contour.map(([px, py]) => [cx + px * rx, cy + py * ry]), tension: slot.tension, cx, cy, rx, ry }
}

const slotArea = (slot: Slot) => pieceArea(place(slot, slot.x, slot.y, 1))

// Las piezas de una persona: las primeras que hagan falta, encogidas lo justo para clavar el área y centradas.
function portion(slots: Slot[], region: Region, areas: number[], target: number): Piece[] {
  if (target <= 0) return []
  let used = 0
  let sum = 0
  while (used < slots.length && sum < target * (1 - 1e-9)) sum += areas[used++]
  const taken = slots.slice(0, used)
  const scale = Math.sqrt(target / sum)
  const mean = (axis: 'x' | 'y') => taken.reduce((total, slot, index) => total + slot[axis] * areas[index], 0) / sum
  const [dx, dy] = [region.x - mean('x'), region.y - mean('y')]
  return taken.map((slot) => place(slot, slot.x + dx, slot.y + dy, scale))
}

// Las regiones se reparten entre los (como mucho cuatro) alimentos de más gramos, en su orden; las mismas en todos
// los platos. La ración mayor de cada alimento llena su región y las demás se dibujan en proporción.
export function plateLayout(foods: PlateInput[], people: number): PlateFood[][] {
  const total = (food: PlateInput) => food.grams.reduce((sum, grams) => sum + grams, 0)
  const biggest = new Set([...foods].sort((a, b) => total(b) - total(a)).slice(0, MAX_DRAWN))
  const drawn = foods.filter((food) => biggest.has(food) && total(food) > 0)
  const plates: PlateFood[][] = Array.from({ length: people }, () => [])

  drawn.forEach((food, index) => {
    const region = REGIONS[drawn.length - 1][index]
    const { shape, tone } = foodShape(food.name, food.mainKind)
    const seed = hashSeed(food.key)
    const slots = slotsFor(shape, region, randomFrom(seed))
    const areas = slots.map(slotArea)
    const capacity = areas.reduce((sum, area) => sum + area, 0)
    const max = Math.max(...food.grams)
    plates.forEach((plate, person) => {
      const pieces = portion(slots, region, areas, (capacity * food.grams[person]) / max)
      if (pieces.length > 0) plate.push({ key: food.key, shape, tone, seed, pieces })
    })
  })
  return plates
}
