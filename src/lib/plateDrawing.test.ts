import { describe, expect, it } from 'vitest'
import { PLATE, pieceArea, plateLayout, samplePath, smoothPath, type Piece, type PlateFood, type PlateInput, type Point } from './plateDrawing'

const NAMES = ['Pechuga de pollo', 'Patatas', 'Albóndigas', 'Arroz', 'Judías verdes', 'Yogur']
const input = (name: string, grams: number[]): PlateInput => ({ key: `f-${name}`, name, mainKind: null, grams })
const areaOf = (plate: PlateFood[], name: string) =>
  plate.find((food) => food.key === `f-${name}`)?.pieces.reduce((sum, piece) => sum + pieceArea(piece), 0) ?? 0
const SHARES = [[50, 50], [60, 40], [55, 45], [90, 10], [100, 0], [3, 97]]

// Alimentos de uno a cuatro por plato, con cada silueta en cada hueco.
const cases = SHARES.flatMap((share) =>
  NAMES.flatMap((_, start) => [1, 2, 3, 4].map((count) => Array.from({ length: count }, (__, i) => input(NAMES[(start + i) % NAMES.length], share)))),
)

const inside = (point: Point, polygon: Point[]) =>
  polygon.reduce((odd, [x, y], index) => {
    const [px, py] = polygon.at(index - 1)!
    return y > point[1] !== py > point[1] && point[0] < ((px - x) * (point[1] - y)) / (py - y) + x ? !odd : odd
  }, false)
const overlap = (a: Piece, b: Piece) => {
  const [first, second] = [a, b].map((piece) => samplePath(piece.points, piece.tension))
  return first.filter((point) => inside(point, second)).length / first.length
}

describe('plateLayout', () => {
  it.each([[60, 40], [90, 10], [58, 42]])('el área de cada alimento guarda la razón exacta %i/%i', (a, b) => {
    for (const name of NAMES) {
      const [one, two] = plateLayout([input(name, [a * 4, b * 4])], 2)
      expect(areaOf(one, name) / (areaOf(one, name) + areaOf(two, name))).toBeCloseTo(a / 100, 4)
    }
  })

  it('quien no lleva de un alimento no lo tiene dibujado', () => {
    const [one, two] = plateLayout([input('Arroz', [100, 0])], 2)
    expect(one).toHaveLength(1)
    expect(two).toEqual([])
  })

  it('nada se sale del plato', () => {
    for (const foods of cases)
      for (const plate of plateLayout(foods, 2))
        for (const piece of plate.flatMap((food) => food.pieces))
          for (const [x, y] of samplePath(piece.points, piece.tension))
            expect(Math.hypot(x - PLATE.center, y - PLATE.center)).toBeLessThanOrEqual(PLATE.inner)
  })

  it('las piezas de un alimento no se pisan', () => {
    for (const foods of cases)
      for (const plate of plateLayout(foods, 2))
        for (const food of plate)
          food.pieces.forEach((piece, index) =>
            food.pieces.slice(index + 1).forEach((other) => expect(overlap(piece, other)).toBeLessThan(0.05)),
          )
  })

  it('dibuja como mucho los cuatro alimentos de más gramos', () => {
    const foods = NAMES.map((name, index) => input(name, [index + 1, index + 1]))
    const [plate] = plateLayout(foods, 2)
    expect(plate.map((food) => food.key)).toEqual(NAMES.slice(2).map((name) => `f-${name}`))
  })

  it('la porción menor lleva menos piezas y ninguna lleva más de las previstas', () => {
    const [one, two] = plateLayout([input('Pechuga de pollo', [70, 30])], 2)
    expect(one[0].pieces.length).toBeLessThanOrEqual(3)
    expect(two[0].pieces.length).toBeLessThan(one[0].pieces.length)
  })

  it('es determinista', () => {
    const foods = [input('Pechuga de pollo', [60, 40]), input('Patatas', [55, 45])]
    const draw = () => plateLayout(foods, 2).flatMap((plate) => plate.flatMap((food) => food.pieces.map((piece) => smoothPath(piece.points, piece.tension))))
    expect(draw()).toEqual(draw())
  })
})
