import { useState } from 'react'
import type { DraftPack } from '@/lib/packDraft'
import { cn } from '@/lib/utils'

// Por debajo de esta parte del ancho, el número no cabe en su tramo.
const MIN_LABEL_SHARE = 0.08
const pct = (share: number): string => `${(share * 100).toFixed(2)}%`
const MOVE = 'transition-[clip-path] duration-[360ms] ease-enter motion-reduce:transition-none'

type Part = { key: string; start: number; size: number; number: number | null; gap: boolean }

// El número de un tramo: al desaparecer se funde con el que tenía, sin pasar a «–».
function Tag({ part, spare }: { part: Part; spare: boolean }) {
  const [last, setLast] = useState(part.number)
  if (part.number !== null && part.number !== last) setLast(part.number)
  const visible = part.number !== null && part.size > MIN_LABEL_SHARE
  return (
    <span
      className={cn(
        'absolute inset-0 flex items-center ease-enter [transition:transform_360ms_var(--ease-enter),opacity_160ms_ease-out] motion-reduce:[transition:opacity_150ms_ease-out]',
        visible ? 'opacity-100' : 'opacity-0 [transition:transform_360ms_var(--ease-enter),opacity_80ms_ease-out]',
      )}
      style={{ transform: `translateX(${pct(part.start + part.size / 2)})` }}
    >
      <b
        className={cn(
          '-translate-x-1/2 text-label leading-[18px] font-bold tabular-nums',
          spare ? 'rounded-[5px] bg-card px-1.5 text-foreground dark:bg-background' : 'text-primary-foreground',
        )}
      >
        {last}
      </b>
    </span>
  )
}

// La barra es la compra entera: un tramo liso por paquete y, rayado y el último, el sobrante.
export function PacksBar({ drafts, total, spare, numbers }: { drafts: DraftPack[]; total: number; spare: number; numbers: (number | null)[] }) {
  const whole = Math.max(total, 1)
  const sizes = [...drafts.map((draft) => draft.grams / whole), spare / whole]
  const parts: Part[] = sizes.map((size, index) => ({
    key: drafts[index]?.key ?? 'spare',
    start: sizes.slice(0, index).reduce((sum, before) => sum + before, 0),
    size,
    number: numbers[index],
    gap: index < drafts.length && (spare > 0 || drafts.slice(index + 1).some((other) => other.grams > 0)),
  }))
  const rest = parts[drafts.length]
  const packs = parts.slice(0, drafts.length)
  const clip = ({ start, size, gap }: Part): string => {
    const right = pct(Math.max(0, 1 - start - size))
    return `inset(0 ${gap && size > 0 ? `calc(${right} + 2px)` : right} 0 ${pct(start)} round 4px)`
  }
  return (
    <div aria-hidden className="relative h-6 overflow-hidden rounded-[8px] bg-card dark:bg-background">
      <span className={cn('bar-spare absolute inset-0', MOVE)} style={{ clipPath: clip(rest) }} />
      {packs.map((one) => (
        <span key={one.key} className={cn('absolute inset-0 bg-primary', MOVE)} style={{ clipPath: clip(one) }} />
      ))}
      {packs.map((one) => (
        <Tag key={one.key} part={one} spare={false} />
      ))}
      <Tag part={rest} spare />
    </div>
  )
}
