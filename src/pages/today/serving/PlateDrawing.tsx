import { useId } from 'react'
import type { FoodTone } from '@/lib/foodShape'
import { PLATE, randomFrom, smoothPath, type Piece, type PlateFood, type Point } from '@/lib/plateDrawing'

// Un plato con lo que le toca a una persona (issue 365). Los colores son los tokens `--food-*` y `--plate*`.
const tone = (name: FoodTone, part: 'base' | 'light' | 'edge' = 'base') => `var(--food-${name}${part === 'base' ? '' : `-${part}`})`
const n = (value: number) => Math.round(value * 10) / 10

const path = (piece: Piece) => smoothPath(piece.points, piece.tension)
// El mismo contorno encogido hacia su centro y desplazado: la sombra y la cara iluminada.
const inset = (piece: Piece, kx: number, ky: number, dx = 0, dy = 0) =>
  smoothPath(piece.points.map(([x, y]): Point => [piece.cx + (x - piece.cx) * kx + dx, piece.cy + (y - piece.cy) * ky + dy]), piece.tension)

// Trazos cortos en cualquier dirección repartidos por la caja de la pieza (hierbas y granos).
function dashes(piece: Piece, count: number, length: number, seed: number, spread = 1): string {
  const rnd = randomFrom(seed)
  return Array.from({ length: count }, () => {
    const x = piece.cx + rnd(-spread, spread) * piece.rx
    const y = piece.cy + rnd(-spread, spread) * piece.ry
    const angle = rnd(0, Math.PI)
    return `M${n(x)} ${n(y)}l${n(length * Math.cos(angle))} ${n(length * Math.sin(angle))}`
  }).join('')
}

const stroke = (d: string, color: string, width: number, opacity = 1) => (
  <path d={d} fill="none" stroke={color} strokeWidth={width} strokeOpacity={opacity} strokeLinecap="round" />
)
const shadow = (piece: Piece, dx: number, dy: number) => <path d={inset(piece, 1, 1, dx, dy)} fill="var(--food-shadow)" fillOpacity={0.28} />

type ShapeProps = { food: PlateFood; piece: Piece; index: number; clip: string }

// Filete: cara dorada con las marcas de la parrilla (vetas claras en el salmón).
function Fillet({ food, piece, index, clip }: ShapeProps) {
  const w = piece.rx * 2
  const marks = [[-0.22, 0.13], [-0.02, 0.17], [0.18, 0.11]]
    .map(([k, l]) => `M${n(piece.cx + w * (k + l * 0.55))} ${n(piece.cy - piece.ry * l * 2.6)}L${n(piece.cx + w * (k - l * 0.55))} ${n(piece.cy + piece.ry * l * 2.6)}`)
    .join('')
  const pink = food.tone === 'pink'
  // El pescado blanco lleva las vetas en su borde, no tostadas como la carne.
  const sear = food.tone === 'cream' ? tone(food.tone, 'edge') : 'var(--food-sear)'
  return (
    <>
      {shadow(piece, 1.2, 2.4)}
      <path d={path(piece)} fill={tone(food.tone)} />
      <g clipPath={`url(#${clip})`}>
        <path d={inset(piece, 0.9, 0.86, -w * 0.005, -w * 0.015)} fill={tone(food.tone, 'light')} />
        {stroke(marks, pink ? 'var(--food-gloss)' : sear, Math.max(2, w * 0.036), 0.75)}
      </g>
      {stroke(
        `M${n(piece.cx - w * 0.37)} ${n(piece.cy - piece.ry * 0.18)}Q${n(piece.cx - w * 0.28)} ${n(piece.cy - piece.ry * 0.68)} ${n(piece.cx - w * 0.07)} ${n(piece.cy - piece.ry * 0.7)}`,
        'var(--food-gloss)',
        Math.max(2, w * 0.04),
      )}
      {stroke(dashes(piece, 6, 2.4, food.seed + index, 0.55), 'var(--food-herb)', 1.7)}
      <path d={path(piece)} fill="none" stroke={tone(food.tone, 'edge')} strokeWidth={1.1} />
    </>
  )
}

function Chunk({ food, piece, index }: ShapeProps) {
  return (
    <>
      {shadow(piece, 0.9, 2.2)}
      <path d={path(piece)} fill={tone(food.tone)} stroke={tone(food.tone, 'edge')} strokeWidth={0.9} />
      <path d={inset(piece, 0.8, 0.8, -0.5, -1.3)} fill={tone(food.tone, 'light')} />
      {index % 2 === 1 && stroke(`M${n(piece.cx - 2)} ${n(piece.cy - 1)}l2.4 1.2`, 'var(--food-herb)', 1.7)}
    </>
  )
}

function Ball({ food, piece, index }: ShapeProps) {
  const r = piece.rx
  const [gx, gy] = [piece.cx - r * 0.3, piece.cy - r * 0.4]
  // Huevo (la única bola amarilla): clara con su yema.
  if (food.tone === 'yellow') {
    return (
      <>
        {shadow(piece, 1, 2.6)}
        <path d={path(piece)} fill={tone('cream', 'light')} stroke={tone('cream', 'edge')} strokeWidth={1} />
        <circle cx={n(piece.cx)} cy={n(piece.cy)} r={n(r * 0.48)} fill={tone('yellow')} />
        <ellipse cx={n(piece.cx - r * 0.14)} cy={n(piece.cy - r * 0.18)} rx={n(r * 0.16)} ry={n(r * 0.1)} fill="var(--food-gloss)" />
      </>
    )
  }
  return (
    <>
      {shadow(piece, 1, 2.6)}
      <path d={path(piece)} fill={tone(food.tone)} stroke={tone(food.tone, 'edge')} strokeWidth={1} />
      <ellipse cx={n(piece.cx - r * 0.14)} cy={n(piece.cy - r * 0.18)} rx={n(r * 0.7)} ry={n(r * 0.64)} fill={tone(food.tone, 'light')} />
      <ellipse cx={n(gx)} cy={n(gy)} rx={n(r * 0.28)} ry={n(r * 0.15)} fill="var(--food-gloss)" fillOpacity={0.75} transform={`rotate(-28 ${n(gx)} ${n(gy)})`} />
      {r > 6 && stroke(dashes(piece, 3, 0.4, food.seed + index, 0.45), tone(food.tone, 'edge'), 2.2, 0.75)}
    </>
  )
}

// Grano: granos alargados si es arroz o quinoa (crema) y redondos si es legumbre.
function Grain({ food, piece, clip }: ShapeProps) {
  const count = Math.round((piece.rx * piece.ry) / 9)
  const rice = food.tone === 'cream'
  const [length, width] = rice ? [4.4, 2.4] : [0.6, 4]
  return (
    <>
      {shadow(piece, 1, 2.4)}
      <path d={path(piece)} fill={tone(food.tone)} />
      <g clipPath={`url(#${clip})`}>
        {stroke(dashes(piece, count, length, food.seed), tone(food.tone, 'edge'), width)}
        {stroke(dashes(piece, count, length, food.seed + 1), tone(food.tone, 'light'), width, rice ? 1 : 0.85)}
        {stroke(dashes(piece, Math.round(count / 3), length, food.seed + 2), tone(food.tone), width)}
      </g>
      <path d={path(piece)} fill="none" stroke={tone(food.tone, 'edge')} strokeWidth={1.1} />
    </>
  )
}

// Tiras (pasta, judías verdes): hebras curvas cruzadas.
function Strips({ food, piece, clip }: ShapeProps) {
  const rnd = randomFrom(food.seed)
  const strands = Array.from({ length: Math.round((piece.rx * piece.ry) / 42) }, () => {
    const x = piece.cx + rnd(-1, 1) * piece.rx
    const y = piece.cy + rnd(-1, 1) * piece.ry
    const angle = rnd(-0.9, 0.9)
    const half = rnd(9, 16)
    const [dx, dy] = [half * Math.cos(angle), half * Math.sin(angle)]
    const bend = rnd(-7, 7)
    return `M${n(x - dx)} ${n(y - dy)}Q${n(x - bend * Math.sin(angle))} ${n(y + bend * Math.cos(angle))} ${n(x + dx)} ${n(y + dy)}`
  })
  return (
    <>
      {shadow(piece, 1, 2.4)}
      <path d={path(piece)} fill={tone(food.tone, 'edge')} />
      <g clipPath={`url(#${clip})`}>
        {strands.map((d) => (
          <g key={d}>
            {stroke(d, tone(food.tone, 'edge'), 5.4)}
            {stroke(d, tone(food.tone), 4)}
            {stroke(d, tone(food.tone, 'light'), 1.3)}
          </g>
        ))}
      </g>
      <path d={path(piece)} fill="none" stroke={tone(food.tone, 'edge')} strokeWidth={1.1} />
    </>
  )
}

// Lo que no tiene silueta propia: un montón con relieve.
function Mound({ food, piece, clip }: ShapeProps) {
  return (
    <>
      {shadow(piece, 1, 2.4)}
      <path d={path(piece)} fill={tone(food.tone)} />
      <g clipPath={`url(#${clip})`}>
        <path d={inset(piece, 0.78, 0.74, -piece.rx * 0.06, -piece.ry * 0.1)} fill={tone(food.tone, 'light')} />
        {stroke(dashes(piece, Math.round((piece.rx * piece.ry) / 40), 1, food.seed), tone(food.tone, 'edge'), 3, 0.6)}
      </g>
      <path d={path(piece)} fill="none" stroke={tone(food.tone, 'edge')} strokeWidth={1.1} />
    </>
  )
}

const SHAPES = { fillet: Fillet, chunks: Chunk, balls: Ball, grain: Grain, strips: Strips, generic: Mound }

type PlateDrawingProps = { foods: PlateFood[]; person: 1 | 2; label: string }

export function PlateDrawing({ foods, person, label }: PlateDrawingProps) {
  // Sin los signos de useId, que romperían `url(#…)`.
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const { width, height, center, radius, inner } = PLATE
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${width} ${height}`} className="block h-auto w-full max-w-[162px]">
      <circle cx={center} cy={center + 3} r={radius} fill="var(--vessel-shadow)" />
      <circle cx={center} cy={center} r={radius} fill={`var(--person-${person})`} />
      <circle cx={center} cy={center} r={radius - 4} fill="var(--plate)" />
      <circle cx={center} cy={center} r={inner} fill="var(--plate-inner)" stroke="var(--border)" strokeWidth={1} />
      {foods.map((food, foodIndex) =>
        food.pieces.map((piece, index) => {
          const Shape = SHAPES[food.shape]
          const clip = `${id}-${foodIndex}-${index}`
          return (
            <g key={clip}>
              <clipPath id={clip}>
                <path d={path(piece)} />
              </clipPath>
              <Shape food={food} piece={piece} index={index} clip={clip} />
            </g>
          )
        }),
      )}
    </svg>
  )
}
