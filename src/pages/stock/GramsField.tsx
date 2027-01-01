import { Minus, Plus, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Fold } from '@/components/Fold'
import { useTween } from '@/components/useTween'
import { formatNumber, parseDecimal } from '@/lib/nutrition'
import { cn } from '@/lib/utils'

const STEP_G = 10

type GramsFieldProps = {
  value: number
  label: string
  // Nombre de lo que se sube o se baja («Quitar 10 g: …»).
  what: string
  big?: boolean
  // Lo que va a la izquierda del campo, en la misma fila.
  children: ReactNode
  hint: string
  canRaise: boolean
  // A qué peso se puede volver (lo propuesto, o lo que constaba en Compra).
  back: number | null
  // Devuelve true si se ha quedado en el tope: la franja sigue abierta hasta tocar otra cosa.
  onCommit: (grams: number) => boolean | void
}

// Un peso que se escribe (se aplica al salir, con Intro o con − / +) y la franja que se abre debajo al tocarlo.
export function GramsField({ value, label, what, big = false, children, hint, canRaise, back, onCommit }: GramsFieldProps) {
  const [typed, setTyped] = useState<string | null>(null)
  const [focused, setFocused] = useState(false)
  const [capped, setCapped] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const { shown, from } = useTween(value)
  const open = focused || capped
  const text = capped ? 'Tope: no queda más sobrante' : hint

  useEffect(() => {
    if (!capped) return
    const release = (event: FocusEvent) => {
      if (!root.current?.contains(event.target as Node)) setCapped(false)
    }
    document.addEventListener('focusin', release)
    return () => document.removeEventListener('focusin', release)
  }, [capped])

  const typedGrams = typed === null ? null : parseDecimal(typed)
  const apply = (next: number) => {
    setTyped(null)
    setCapped(Boolean(onCommit(next)))
  }
  // Un campo vacío o a medias vuelve a lo que había.
  const commit = () => {
    if (typed === null) return
    if (typedGrams === null) return setTyped(null)
    from(typedGrams)
    apply(typedGrams)
  }
  const step = (delta: number) => {
    if (typedGrams !== null) from(typedGrams)
    apply(Math.max(0, (typedGrams ?? value) + delta))
  }
  const stepButton = (delta: number, name: string, icon: ReactNode, disabled: boolean) => (
    <button
      type="button"
      aria-label={`${name} ${STEP_G} g: ${what}`}
      disabled={disabled}
      // El campo no pierde el foco (ni se cierra el teclado).
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => step(delta)}
      className="grid size-11 shrink-0 place-items-center rounded-control border border-border bg-card disabled:opacity-40"
    >
      {icon}
    </button>
  )

  // Lo que se cierra conserva lo último que dijo.
  const [kept, setKept] = useState({ hint: text, back, canRaise, value, capped })
  if (open && (kept.hint !== text || kept.back !== back || kept.canRaise !== canRaise || kept.value !== value || kept.capped !== capped)) {
    setKept({ hint: text, back, canRaise, value, capped })
  }

  return (
    <div
      ref={root}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        commit()
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
      }}
    >
      <div className="flex items-center gap-2.5">
        {children}
        <label
          className={cn(
            'flex h-11 shrink-0 items-center gap-1 rounded-control border px-3 transition-[border-color,box-shadow] duration-150 focus-within:ring-1',
            big ? 'w-32 bg-background' : 'w-[98px] bg-card dark:bg-background',
            capped ? 'border-warning ring-1 ring-warning' : 'border-field-border focus-within:border-primary focus-within:ring-primary',
          )}
        >
          <input
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            aria-label={label}
            value={typed ?? formatNumber(shown, 2)}
            onChange={(event) => {
              setTyped(event.target.value)
              setCapped(false)
            }}
            onFocus={(event) => event.target.select()}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              // Dentro de «Añadir al stock», Intro no envía el formulario.
              event.preventDefault()
              event.currentTarget.blur()
            }}
            className={cn(
              'w-full min-w-0 flex-1 border-0 bg-transparent p-0 text-right tabular-nums outline-none',
              big ? 'text-[21px] font-[750] tracking-[-0.02em]' : 'text-[17px] font-bold',
            )}
          />
          <span className="text-label text-muted-foreground">g</span>
        </label>
      </div>
      <Fold out={!open} quick>
        <div className="flex items-center gap-2 pt-2 pb-0.5">
          {stepButton(-STEP_G, 'Quitar', <Minus className="size-5" strokeWidth={1.9} aria-hidden />, kept.value <= 0)}
          {stepButton(STEP_G, 'Añadir', <Plus className="size-5" strokeWidth={1.9} aria-hidden />, !kept.canRaise)}
          <span
            className={cn(
              'min-w-0 flex-1 text-label tabular-nums',
              kept.capped ? 'font-[650] text-warning-foreground' : 'font-normal text-muted-foreground',
            )}
          >
            {kept.hint}
          </span>
          {kept.back !== null && (
            <button
              type="button"
              aria-label={`Volver a ${formatNumber(kept.back, 2)} gramos`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => apply(kept.back ?? value)}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 px-1 text-label font-[650] whitespace-nowrap text-primary tabular-nums"
            >
              <Undo2 className="size-[18px]" strokeWidth={1.9} aria-hidden />
              {formatNumber(kept.back, 2)} g
            </button>
          )}
        </div>
      </Fold>
    </div>
  )
}
