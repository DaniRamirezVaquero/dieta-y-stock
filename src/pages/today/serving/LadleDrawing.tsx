import { useId } from 'react'
import { randomFrom } from '@/lib/plateDrawing'

const n = (value: number) => Math.round(value * 10) / 10
const STEW = ['var(--food-brown)', 'var(--food-brown-light)', 'var(--food-brown-edge)', 'var(--food-golden)']

// Un cucharón colmado, con el mango del color de la persona (issue 365). Decorativo: la cifra va en texto.
export function LadleDrawing({ person, seed }: { person: 1 | 2; seed: number }) {
  const clip = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const rnd = randomFrom(seed)
  const beans = Array.from({ length: 46 }, (_, index) => {
    const angle = rnd(0, Math.PI * 2)
    const reach = Math.sqrt(rnd())
    return {
      key: index,
      cx: n(31 + 22 * reach * Math.cos(angle)),
      cy: n(60.5 + 7.6 * reach * Math.sin(angle) - 4.5 * (1 - reach)),
      fill: STEW[Math.floor(rnd(0, STEW.length))],
    }
  })
  const carrots = [[20 + rnd(-3, 3), 58], [42 + rnd(-4, 2), 61]]
  const chicken = 31 + rnd(-3, 3)

  return (
    <svg aria-hidden viewBox="0 0 76 96" className="block h-auto w-full max-w-[74px]">
      <clipPath id={clip}>
        <ellipse cx={31} cy={62} rx={24.5} ry={9.5} />
      </clipPath>
      <path d="M54 60C60 44 61 30 62 16" fill="none" stroke="var(--ladle-edge)" strokeWidth={5} strokeLinecap="round" />
      <path d="M60.6 36C61.6 28 62 20 62.4 13C62.8 5 71.5 4 72.2 11" fill="none" stroke={`var(--person-${person})`} strokeWidth={7} strokeLinecap="round" />
      <path d="M3 62C3 80 14 92 31 92S59 80 59 62Z" fill="var(--ladle)" />
      <path d="M10 72C13 81 19 86 27 87.5" fill="none" stroke="var(--plate)" strokeOpacity={0.8} strokeWidth={3} strokeLinecap="round" />
      <ellipse cx={31} cy={62} rx={28} ry={12} fill="var(--ladle-edge)" />
      <ellipse cx={31} cy={62} rx={24.5} ry={9.5} fill="var(--ladle-broth)" />
      {beans.map(({ key, ...bean }) => (
        <ellipse key={key} {...bean} rx={2.9} ry={2} stroke="var(--food-brown-edge)" strokeWidth={0.5} />
      ))}
      {carrots.map(([cx, cy]) => (
        <circle key={cy} cx={n(cx)} cy={cy} r={3.6} fill="var(--food-carrot)" stroke="var(--food-carrot-edge)" strokeWidth={0.8} />
      ))}
      <path d={`M${n(chicken - 6)} 57q3 -5 8 -4t5 5q-3 4 -7 3.4t-6 -4.4Z`} fill="var(--food-golden-light)" stroke="var(--food-golden-edge)" strokeWidth={0.9} />
    </svg>
  )
}
