import type { CSSProperties } from 'react'
import { PROTEIN_BELOW_TARGET_PCT, TARGET_TOLERANCE_PCT, belowProteinTarget, targetFit, type TargetFit } from '@/lib/targetTolerance'
import { cn } from '@/lib/utils'

const PERCENT_TOTAL = 100
// La barra llega siempre al 125 % del objetivo: así la zona cae en el mismo sitio en todas.
const SCALE_OVER_TARGET = 1.25
const BAR_COLOR = { 1: 'bg-person-1', 2: 'bg-person-2' } as const
const PART = 'absolute inset-y-0 left-0 rounded-full'
const percentOf = (value: number, scale: number) => (scale > 0 ? Math.min(PERCENT_TOTAL, (value / scale) * PERCENT_TOTAL) : 0)

const FIT_TEXT: Record<TargetFit, string> = {
  below: 'por debajo del margen',
  within: 'dentro del objetivo',
  above: 'por encima del margen',
}

function fitText(value: number, target: number, isProtein: boolean) {
  if (isProtein) return FIT_TEXT[belowProteinTarget(value, target) ? 'below' : 'within']
  return FIT_TEXT[targetFit(value, target)]
}

type EatenBarProps = { person: 1 | 2; eaten: number; planned: number; target: number; isProtein?: boolean }

// Lo comido llena la barra y, por delante, el plan es un tramo rayado del mismo color (fase 44 D, boceto
// `notas-hoy/barra-hoy.html`, opción A). La zona oscurecida es donde se quiere acabar el día: el objetivo con
// su margen; en la proteína empieza algo más abajo y pasarse sigue contando como dentro.
export function EatenBar({ person, eaten, planned, target, isProtein = false }: EatenBarProps) {
  const scale = target * SCALE_OVER_TARGET
  const belowPct = isProtein ? PROTEIN_BELOW_TARGET_PCT : TARGET_TOLERANCE_PCT
  const from = percentOf(target * (1 - belowPct / PERCENT_TOTAL), scale)
  const to = percentOf(target * (1 + TARGET_TOLERANCE_PCT / PERCENT_TOTAL), scale)
  const planStyle = { width: `${percentOf(planned, scale)}%`, '--bar-color': `var(--person-${person})` } as CSSProperties
  return (
    <>
      <span aria-hidden className="relative block h-2.5 rounded-full bg-secondary">
        {planned > 0 && <span data-bar="plan" className={cn(PART, 'bar-plan')} style={planStyle} />}
        <span data-bar="eaten" className={cn(PART, BAR_COLOR[person], 'bar-grow transition-[width] duration-700 ease-enter motion-reduce:transition-none')} style={{ width: `${percentOf(eaten, scale)}%` }} />
        {target > 0 && (
          <span
            data-bar="zone"
            className="absolute inset-y-0 bg-foreground/25"
            style={{ left: `${from}%`, width: `${to - from}%` }}
          />
        )}
      </span>
      {/* La barra no se lee: lo que dibuja se dice aquí. */}
      {target > 0 && (
        <span className="sr-only">
          Comido: {fitText(eaten, target, isProtein)}.{planned > 0 && ` Plan: ${fitText(planned, target, isProtein)}.`}
        </span>
      )}
    </>
  )
}
