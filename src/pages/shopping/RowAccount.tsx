import { ChevronRight, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type CSSProperties, type Ref } from 'react'
import { Link } from 'react-router'
import { Appear } from '@/components/Appear'
import { DrawnCheck } from '@/components/DrawnCheck'
import { pulse } from '@/components/usePulseOnChange'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { lowerFirst } from '@/lib/foodExclusionsView'
import { UNIT_GRAMS_MAX } from '@/lib/amountLimits'
import { parseAmount } from '@/lib/fractions'
import { describeUse, MAX_USES_SHOWN } from '@/lib/needUses'
import { formatNumber } from '@/lib/nutrition'
import type { AccountMeal, PurchaseAccount } from '@/lib/purchaseAccount'
import { purchaseAmountParts, purchaseAmountText, type PurchaseAmount } from '@/lib/purchaseRounding'
import { cookingCardPath } from '@/routes/paths'
import { cn } from '@/lib/utils'

// Las líneas entran en orden de lectura; el escalonado se para en la octava.
const STAGGER_LINES = 8
const LINE_MS = 30
const LINE_DELAY_MS = 60
const TOTAL_MS = 160
const COUNT_MS = 300
const delayOf = (index: number) => ({ '--i': Math.min(index, STAGGER_LINES) }) as CSSProperties

const gramsText = (grams: number) => `${formatNumber(grams, 0)} g`
const signedText = (grams: number) => `${grams > 0 ? '+' : '−'}${gramsText(Math.abs(grams))}`

// «A comprar» sale con lo que hace falta y después cuenta hasta lo que se compra. Solo al abrir, y no con formatos
// enteros ni con «reducir movimiento» (null = la cifra final).
function useOpeningCount(from: number, to: number, delay: number): number | null {
  const [start] = useState(() => ({ from, to, delay }))
  const [value, setValue] = useState<number | null>(() =>
    start.from > 0 && start.from !== start.to && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? start.from : null,
  )
  const [counting] = useState(value !== null)
  useEffect(() => {
    if (!counting) return
    let frame = 0
    const timer = window.setTimeout(() => {
      const began = performance.now()
      const tick = (now: number) => {
        const done = Math.min(1, Math.max(0, (now - began) / COUNT_MS))
        setValue(done < 1 ? Math.round(start.from + (start.to - start.from) * (1 - (1 - done) ** 3)) : null)
        if (done < 1) frame = window.requestAnimationFrame(tick)
      }
      frame = window.requestAnimationFrame(tick)
    }, start.delay)
    return () => {
      window.clearTimeout(timer)
      window.cancelAnimationFrame(frame)
    }
  }, [counting, start])
  // Si la cuenta cambia (se ha guardado el paquete), ya no se cuenta: manda la cifra nueva.
  return to === start.to ? value : null
}

function MealLine({ meal, index, who }: { meal: AccountMeal; index: number; who?: string }) {
  const { use } = meal
  const { when, what } = describeUse(use)
  const amount = gramsText(meal.grams)
  // Issue 244: esa persona lo come en lugar de otra cosa.
  const instead = who && use.replaces ? `${who}, en vez de ${lowerFirst(use.replaces)}` : null
  const batch = use.batchMeals && use.batchMeals > 1 ? `Para una tanda de ${use.batchMeals} comidas` : null
  const extras = [instead, batch].filter((text) => text !== null)
  return (
    <li className="account-line" style={delayOf(index)}>
      <Link
        to={cookingCardPath(use.date, use.meal)}
        className="flex min-h-12 items-center gap-1.5 py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
        aria-label={`${when}: ${what}, ${extras.map((text) => `${text}, `).join('')}${amount}. Abrir la ficha de cocina`}
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-body break-words">{what}</span>
          <span className="text-label font-normal text-muted-foreground tabular-nums">{when}</span>
          {extras.map((text) => (
            <span key={text} className="text-label font-normal break-words text-muted-foreground">
              {text}
            </span>
          ))}
        </span>
        <span className="shrink-0 font-[650] tabular-nums">{amount}</span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
      </Link>
    </li>
  )
}

type StepProps = { label: string; amount: string; index: number; strong?: boolean; separated?: boolean; ref?: Ref<HTMLLIElement> }

// La misma columna de cifras que las comidas (a la derecha queda el hueco de su flecha).
function Step({ label, amount, index, strong = false, separated = false, ref }: StepProps) {
  return (
    <li
      ref={ref}
      className={cn('account-line flex min-h-8 items-baseline gap-3 pr-[1.375rem]', separated && 'mt-1.5 border-t border-border pt-1.5')}
      style={delayOf(index)}
    >
      <span className={cn('min-w-0 flex-1 break-words tabular-nums', strong ? 'font-[650]' : 'text-muted-foreground')}>{label}</span>
      <span className="shrink-0 font-[650] tabular-nums">{amount}</span>
    </li>
  )
}

// «¿Cuánto trae el paquete?»: una vez dicho, la lista pide paquetes enteros.
function PackQuestion({ name, index, onSave }: { name: string; index: number; onSave: (grams: number) => Promise<string | null> }) {
  const errorId = useId()
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    const grams = parseAmount(text)
    if (grams === null || grams <= 0 || grams > UNIT_GRAMS_MAX) {
      return setError(`Escribe los gramos que trae, entre 1 y ${UNIT_GRAMS_MAX}.`)
    }
    setError(null)
    setSaving(true)
    const failed = await onSave(grams)
    setSaving(false)
    setError(failed)
  }

  return (
    <form
      className="account-line mt-3 flex flex-col gap-2 border-t border-border pt-3"
      style={delayOf(index)}
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <p className="text-body">
        <b className="font-[650]">¿Cuánto trae el paquete?</b>{' '}
        <span className="text-muted-foreground">Lo dices una vez y la lista pedirá paquetes enteros.</span>
      </p>
      <div className="flex gap-2">
        <label className="flex h-11 min-w-0 flex-1 items-center gap-1 rounded-control border border-input bg-background pr-3 focus-within:outline-2 focus-within:outline-solid focus-within:outline-ring">
          <Input
            inputMode="decimal"
            autoComplete="off"
            aria-label={`Gramos que trae el paquete de ${name}`}
            aria-invalid={error !== null}
            aria-describedby={error ? errorId : undefined}
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="h-10 min-w-0 border-0 bg-transparent tabular-nums shadow-none focus-visible:outline-0 focus-visible:ring-0"
          />
          <span className="text-muted-foreground">g</span>
        </label>
        <Button type="submit" disabled={saving}>
          {saving ? 'Guardando…' : 'Guardar'}
        </Button>
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
    </form>
  )
}

type RowAccountProps = {
  id: string
  name: string
  account: PurchaseAccount
  toBuy: PurchaseAmount
  // Nombres de la casa, para decir de quién es lo que va en lugar de otra cosa.
  names?: ReadonlyMap<string, string>
  // Ausente si no se pregunta cuánto trae el paquete.
  onSavePack?: (grams: number) => Promise<string | null>
  onClose: () => void
  ref: Ref<HTMLDivElement>
}

export function RowAccount({ id, name, account, toBuy, names, onSavePack, onClose, ref }: RowAccountProps) {
  const [allMeals, setAllMeals] = useState(false)
  const [saved, setSaved] = useState(false)
  const roundingRef = useRef<HTMLLIElement>(null)
  const totalRef = useRef<HTMLSpanElement>(null)

  const title = `Por qué ${purchaseAmountText(toBuy)}`
  const shown = allMeals ? account.meals : account.meals.slice(0, MAX_USES_SHOWN)
  const hidden = account.meals.slice(shown.length)
  // El orden de lectura de las líneas, para escalonarlas.
  let line = 0
  const next = () => line++

  const lines = (
    <>
      {shown.map((meal) => (
        <MealLine
          key={`${meal.use.date}|${meal.use.meal}|${meal.use.dishName}|${meal.use.prep ?? ''}|${meal.use.userId ?? ''}|${meal.use.replaces ?? ''}|${meal.use.added ?? ''}`}
          meal={meal}
          index={next()}
          who={meal.use.userId ? names?.get(meal.use.userId) : undefined}
        />
      ))}
      {hidden.length > 0 && (
        <li className="account-line" style={delayOf(next())}>
          <Button type="button" variant="ghost" className="-ml-3 text-primary" onClick={() => setAllMeals(true)}>
            Ver {hidden.length} {hidden.length === 1 ? 'comida' : 'comidas'} más, {gramsText(hidden.reduce((sum, meal) => sum + meal.grams, 0))}
          </Button>
        </li>
      )}
      {account.light && (
        <li className="account-line flex min-h-12 items-center gap-3 pr-[1.375rem]" style={delayOf(next())}>
          <span className="flex min-w-0 flex-1 flex-col">
            <span>Desayunos y meriendas</span>
            <span className="text-label font-normal text-muted-foreground tabular-nums">
              {account.light.count} {account.light.count === 1 ? 'comida' : 'comidas'}
            </span>
          </span>
          <span className="shrink-0 font-[650] tabular-nums">{gramsText(account.light.grams)}</span>
        </li>
      )}
      {account.loose.map((step) => (
        <Step key={step.key} label={step.label} amount={gramsText(step.grams)} index={next()} />
      ))}
      {account.needTotal !== null && <Step label="Hace falta" amount={gramsText(account.needTotal)} index={next()} strong separated />}
      {account.steps.map((step, position) => (
        <Step
          key={step.key}
          ref={step.key === 'rounding' ? roundingRef : undefined}
          label={step.label}
          amount={signedText(step.grams)}
          index={next()}
          separated={position === 0 && account.needTotal === null && line > 1}
        />
      ))}
    </>
  )

  // La regla y «A comprar» llegan detrás de la última línea.
  const totalIndex = Math.min(
    shown.length + (hidden.length > 0 ? 1 : 0) + (account.light ? 1 : 0) + account.loose.length + (account.needTotal !== null ? 1 : 0) + account.steps.length,
    STAGGER_LINES,
  )
  const unitless = toBuy.units === null
  const counted = useOpeningCount(unitless ? account.need : 0, unitless ? toBuy.grams : 0, LINE_DELAY_MS + totalIndex * LINE_MS + TOTAL_MS)
  // Mientras cuenta, en la unidad de la cifra final.
  const final = purchaseAmountParts(toBuy)
  const figure =
    counted === null ? final : { unit: final.unit, value: formatNumber(final.unit === 'kg' ? counted / 1000 : counted, final.unit === 'kg' ? 1 : 0) }

  // Al guardar el paquete solo pulsan las cifras que cambian.
  const pulsed = useRef(false)
  useEffect(() => {
    if (!saved || pulsed.current || onSavePack) return
    pulsed.current = true
    pulse(roundingRef.current)
    pulse(totalRef.current)
  }, [saved, onSavePack])

  return (
    <div id={id} ref={ref} tabIndex={-1} role="group" aria-label={`${title} de ${name}`} className="mb-2 rounded-inner bg-secondary p-3">
      {/* Con «reducir movimiento», al venir del editor solo se funde el contenido: el fondo no parpadea. */}
      <div className="motion-reduce:animate-in motion-reduce:fade-in-0 motion-reduce:duration-150">
        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0 text-body font-bold break-words tabular-nums">{title}</p>
          <Button type="button" variant="ghost" size="icon" className="-my-2.5 -mr-2.5 text-muted-foreground" aria-label={`Cerrar: ${title} de ${name}`} onClick={onClose}>
            <X strokeWidth={1.9} aria-hidden />
          </Button>
        </div>
        <ul className="flex flex-col pt-1 text-body">{lines}</ul>
        {account.restock ? (
          <p className="account-line pt-1 text-body text-muted-foreground tabular-nums" style={delayOf(totalIndex)}>
            {account.restock}
          </p>
        ) : (
          <>
            <div className="account-rule my-2 h-0.5 rounded-full bg-foreground" style={delayOf(totalIndex)} />
            <div className="account-total flex items-baseline gap-3 pr-[1.375rem]" style={delayOf(totalIndex)}>
              <span className="flex-1 text-base font-bold">{account.bought ? 'Comprado' : 'A comprar'}</span>
              <span ref={totalRef} className="text-right tabular-nums">
                <span className="text-quantity">{figure.value}</span>
                <span className="text-xs font-semibold text-muted-foreground"> {figure.unit}</span>
              </span>
            </div>
          </>
        )}
        {/* Guardado, la pregunta se pliega; con «reducir movimiento» se quita al momento. */}
        {!(saved && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) && (
          <Appear show={onSavePack !== undefined}>
            {onSavePack && (
              <PackQuestion
                name={name}
                // Entra detrás de «A comprar».
                index={totalIndex + 1}
                onSave={async (grams) => {
                  const failed = await onSavePack(grams)
                  if (!failed) setSaved(true)
                  return failed
                }}
              />
            )}
          </Appear>
        )}
        {saved && (
          <p role="status" className="mt-3 flex items-center gap-2 text-body text-muted-foreground animate-in fade-in-0 duration-200">
            <DrawnCheck className="text-primary" />
            Guardado en la ficha del alimento
          </p>
        )}
      </div>
    </div>
  )
}
