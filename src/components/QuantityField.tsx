import { Check, ChevronDown, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { Fragment, useId, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react'
import { Button } from '@/components/ui/button'
import { GRAMS_UNIT, SERVINGS_UNIT, toGrams, type UnitChoice } from '@/lib/amountUnits'
import { formatDecimal } from '@/lib/decimal'
import { parseAmount } from '@/lib/fractions'
import { cn } from '@/lib/utils'
import { SHEET_MOTION, SHEET_OVERLAY } from '@/components/motion'

type QuantityFieldProps = {
  value: string
  onChange: (text: string) => void
  unit: UnitChoice
  // Con más de una unidad el chip abre la hoja; con una sola es texto fijo.
  units: readonly UnitChoice[]
  onUnitChange?: (key: string) => void
  // Nombre del alimento: va en el subtítulo de la hoja y en el nombre accesible del campo.
  foodName?: string
  // Nombre accesible del campo si no sirve el de por defecto («Cantidad de {alimento} en {unidad}»), p. ej. con la persona.
  inputLabel?: string
  // Variante ancha (formularios a ancho completo): etiqueta visible «Cantidad» y anchos no fijos.
  wide?: boolean
  label?: string
  // Botones − y + pegados al campo (solo en la variante ancha).
  before?: ReactNode
  after?: ReactNode
  invalid?: boolean
  // Mensaje de error: ocupa el sitio de la equivalencia.
  error?: string
  // Ids de otros elementos que describen el campo (un aviso, un error de fuera).
  describedBy?: string
  // Gramos de lo escrito, si quien llama ya los tiene calculados; undefined = se calculan de `value`.
  grams?: number | null
  // Fuerza si hay cifra: por defecto no la hay cuando la unidad no pesa («A ojo»).
  hideAmount?: boolean
  disabled?: boolean
  selectOnFocus?: boolean
  id?: string
  ref?: Ref<HTMLInputElement>
  className?: string
}

const optionName = (option: UnitChoice) => (option.key === GRAMS_UNIT.key ? 'Gramos (g)' : option.label)
const optionWeight = (option: UnitChoice) =>
  option.key === GRAMS_UNIT.key ? '' : option.grams === null ? 'sin pesar' : `${formatDecimal(option.grams, 2)} g`

// Cantidad con su unidad en un solo campo segmentado: la cifra a la izquierda y, dentro del mismo borde, el chip de la
// unidad, que abre una hoja inferior con las unidades del alimento y lo que pesa cada una. En el compacto con varias
// unidades el campo y sus dos partes miden siempre lo mismo (la unidad larga se corta con «…» y entera va en la hoja);
// con una sola se ciñe a la cifra y la unidad, alineado a la derecha del mismo hueco. En la ancha no hay anchos fijos.
export function QuantityField({
  value,
  onChange,
  unit,
  units,
  onUnitChange,
  foodName,
  inputLabel,
  wide = false,
  label = 'Cantidad',
  before,
  after,
  invalid = false,
  error,
  describedBy,
  grams,
  hideAmount,
  disabled = false,
  selectOnFocus = false,
  id,
  ref,
  className,
}: QuantityFieldProps) {
  const base = useId()
  const inputId = id ?? `${base}-input`
  const eqId = `${base}-eq`
  const errorId = `${base}-error`
  const [open, setOpen] = useState(false)
  const selectedRef = useRef<HTMLLIElement | null>(null)
  const listRef = useRef<HTMLUListElement | null>(null)

  const hasChoice = units.length > 1
  const noAmount = hideAmount ?? unit.grams === null
  const isInvalid = invalid || Boolean(error)
  const written = parseAmount(value)
  const computed = written !== null && unit.grams !== null ? toGrams(written, { ...unit, grams: unit.grams }) : null
  const total = grams === undefined ? computed : grams
  // Solo las unidades de peso tienen equivalencia: en gramos sobra y en raciones no existe.
  const weighs = unit.key !== GRAMS_UNIT.key && unit.key !== SERVINGS_UNIT.key
  const equivalence = weighs && unit.grams !== null && total !== null ? `= ${formatDecimal(total, 2)} g` : ''
  const unitText = unit.key === GRAMS_UNIT.key ? 'gramos' : unit.label
  const chipName = `Unidad: ${unit.label}${unit.grams !== null && unit.key !== GRAMS_UNIT.key ? `, ${formatDecimal(unit.grams, 2)} g` : ''}. Cambiar unidad`
  const hasSteps = Boolean(before || after)
  const ordered = [...units.filter((option) => option.grams !== null), ...units.filter((option) => option.grams === null)]
  const firstEye = ordered.findIndex((option) => option.grams === null)

  const choose = (key: string) => {
    onUnitChange?.(key)
    setOpen(false)
  }

  function handleListKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    const items = [...(listRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])]
    const current = items.indexOf(document.activeElement as HTMLElement)
    const go = (index: number) => {
      event.preventDefault()
      items[(index + items.length) % items.length]?.focus()
    }
    if (event.key === 'ArrowDown') go(current + 1)
    else if (event.key === 'ArrowUp') go(current < 0 ? items.length - 1 : current - 1)
    else if (event.key === 'Home') go(0)
    else if (event.key === 'End') go(items.length - 1)
    else if ((event.key === 'Enter' || event.key === ' ') && current >= 0) {
      event.preventDefault()
      choose(ordered[current].key)
    }
  }

  const chipBox = cn('m-[3px] flex min-w-11 items-center rounded-[12px] text-[13.5px] font-[650]', noAmount ? 'min-w-0 flex-1' : wide ? 'max-w-[60%] min-w-0' : 'w-[78px] shrink-0')
  const chip = hasChoice ? (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={chipName}
          className={cn(
            chipBox,
            'group relative gap-0.5 bg-muted pr-[5px] pl-2 text-foreground outline-offset-1 after:absolute after:-inset-[3px] after:content-[""] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring disabled:cursor-not-allowed',
            hasSteps && !noAmount && 'max-w-[46%]',
          )}
        >
          <span className="min-w-0 flex-1 truncate text-left">{unit.label}</span>
          <ChevronDown className="size-4 shrink-0 transition-transform group-aria-expanded:rotate-180" strokeWidth={2} aria-hidden />
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={SHEET_OVERLAY} />
        <Dialog.Content
          aria-modal="true"
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            selectedRef.current?.focus()
          }}
          className={`${SHEET_MOTION} fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] max-w-[560px] flex-col gap-1 overflow-y-auto rounded-t-sheet bg-card p-2 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-flotante`}
        >
          <div className="flex items-start gap-2 pt-1 pr-1 pl-3">
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-section">
                Unidad
              </Dialog.Title>
              <Dialog.Description className="text-label font-normal break-words text-muted-foreground">{foodName ?? 'Elige cómo escribir la cantidad.'}</Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <Button type="button" size="icon" variant="outline" aria-label="Cerrar">
                <X strokeWidth={1.9} aria-hidden />
              </Button>
            </Dialog.Close>
          </div>
          <ul ref={listRef} role="listbox" aria-label={`Unidad de ${foodName ?? 'la cantidad'}`} onKeyDown={handleListKeyDown} className="m-0 list-none p-0">
            {ordered.map((option, index) => {
              const selected = option.key === unit.key
              return (
                <Fragment key={option.key}>
                  {index === firstEye && firstEye > 0 && <li role="presentation" className="mx-3 my-1.5 h-px bg-border" />}
                  <li
                    ref={selected ? selectedRef : undefined}
                    role="option"
                    tabIndex={-1}
                    aria-selected={selected}
                    onClick={() => choose(option.key)}
                    className={cn(
                      'flex min-h-[52px] cursor-pointer items-center gap-3 rounded-inner px-3 py-2 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring',
                      selected && 'bg-muted',
                    )}
                  >
                    <span className="min-w-0 flex-1 text-body font-[650] break-words">{optionName(option)}</span>
                    <span className="text-[13.5px] whitespace-nowrap tabular-nums text-muted-foreground">{optionWeight(option)}</span>
                    <Check className={cn('size-5 shrink-0 text-primary', !selected && 'invisible')} strokeWidth={1.9} aria-hidden />
                  </li>
                </Fragment>
              )
            })}
          </ul>
          <p className="mx-3 mt-2 text-label font-normal text-muted-foreground">Al cambiar de unidad se mantienen los gramos.</p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  ) : (
    <span
      aria-hidden
      className={cn(chipBox, 'justify-start pl-2 font-semibold text-muted-foreground', wide ? 'shrink-0' : 'w-auto max-w-[78px] min-w-0 pr-2.5 pl-0', !wide && noAmount && 'pl-2.5')}
      data-testid="quantity-unit-fixed"
    >
      <span className="truncate">{unit.label}</span>
    </span>
  )

  const describedIds = cn(describedBy, !noAmount && eqId, error && errorId) || undefined
  const equivalenceEl = (
    <p id={eqId} aria-live="polite" className={cn('text-label font-normal tabular-nums text-muted-foreground empty:hidden', !wide && 'pr-1')}>
      {error ? '' : equivalence}
    </p>
  )
  const errorEl = error && (
    <p id={errorId} className={cn('text-label text-destructive tabular-nums', wide ? 'text-right' : 'pr-1')}>
      {error}
    </p>
  )

  const segment = (
    <div
      className={cn(
        'flex h-11 items-stretch rounded-control border border-field-border bg-background has-[input:focus]:outline-2 has-[input:focus]:outline-offset-2 has-[input:focus]:outline-solid has-[input:focus]:outline-ring',
        wide ? 'min-w-0 flex-1' : cn('max-w-full shrink-0', hasChoice && 'w-[150px]'),
        isInvalid && 'border-2 border-destructive',
        disabled && 'opacity-50',
      )}
    >
      {!noAmount && (
        <input
          ref={ref}
          id={inputId}
          // En la ancha, la etiqueta visible da el nombre; con una sola unidad lleva la unidad.
          aria-label={wide ? (hasChoice ? undefined : `${label} (${unit.label})`) : (inputLabel ?? `Cantidad de ${foodName ?? 'alimento'} en ${unitText}`)}
          aria-invalid={isInvalid || undefined}
          aria-describedby={describedIds}
          inputMode="decimal"
          autoComplete="off"
          disabled={disabled}
          value={value}
          onFocus={selectOnFocus ? (event) => event.target.select() : undefined}
          onChange={(event) => onChange(event.target.value)}
          className={cn(
            'min-w-0 bg-transparent font-[650] tabular-nums outline-none disabled:cursor-not-allowed',
            wide ? cn('flex-1 pr-3 pl-3.5 text-[17px]', hasSteps ? 'text-center' : 'text-left') : 'w-16 shrink-0 pr-2 pl-2.5 text-right text-base',
          )}
        />
      )}
      {chip}
    </div>
  )

  if (!wide) {
    return (
      <div className={cn('flex shrink-0 flex-col items-end gap-0.5', !hasChoice && 'w-[150px] max-w-full', className)}>
        {segment}
        {errorEl || equivalenceEl}
      </div>
    )
  }
  return (
    <div className={cn('flex min-w-0 flex-1 flex-col gap-1', className)}>
      <div className="flex items-baseline justify-between gap-2">
        {noAmount ? (
          <span className="text-label text-foreground">{label}</span>
        ) : (
          <label htmlFor={inputId} className="text-label text-foreground">
            {label}
          </label>
        )}
        {equivalenceEl}
      </div>
      <div className="flex min-w-0 items-center gap-2">
        {before}
        {segment}
        {after}
      </div>
      {errorEl}
    </div>
  )
}
