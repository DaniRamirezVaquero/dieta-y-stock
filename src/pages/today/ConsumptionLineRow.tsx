import { useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Food } from '@/lib/foods'
import { lowerFirst } from '@/lib/foodExclusionsView'
import { formatDecimal } from '@/lib/decimal'
import { forWhomText } from '@/lib/mealConfirmationText'
import { allocationText } from '@/lib/mealAllocation'
import { MAX_GRAMS, MAX_SERVINGS, quantityLabel, type ProposalLine } from '@/lib/mealConsumption'
import { roundToQuarter } from '@/lib/fractions'
import { lineAmount, unitLabel } from '@/lib/mealUnits'
import { pluralizeUnit } from '@/lib/text'
import { cn } from '@/lib/utils'
import { AmountField } from './AmountField'
import { RemovedNote, RowButtons, useRestoreFocus, type RowEdit } from './RowActions'
import type { Culillo } from './useCulillos'
import type { DayView } from './useDayPortions'
import { useShownUnit } from './useShownUnit'

const BAD_GRAMS = `De 0 a ${formatDecimal(MAX_GRAMS, 0)} g.`
const BAD_SERVINGS = `Raciones enteras, de 0 a ${MAX_SERVINGS}.`
const badUnits = (line: ProposalLine) =>
  `De 0 a ${formatDecimal(Math.floor(MAX_GRAMS / (line.fieldUnit?.grams ?? 1)), 0)} ${unitLabel(line.fieldUnit ?? null, 2)}.`
const BY_EYE = 'A ojo: no resta del stock'

type LineRowProps = {
  line: ProposalLine
  // Con sus unidades caseras, la cantidad se puede escribir en ellas (no en raciones ni «a ojo»).
  food?: Food
  // Nombre del campo cuando hay otra línea con el mismo nombre (de otra persona o de la olla).
  label?: string
  text: string
  onChange: (text: string) => void
  stock: DayView['stock']
  invalid: boolean
  byEye?: boolean
  culillo?: Culillo | null
  onToggleCulillo?: () => void
  // La cantidad se cambia en otro sitio: aquí solo se enseña (y `onChange` no se usa).
  readOnly?: boolean
  // Quitarla, cambiarla por otro alimento o deshacerlo (solo las líneas con dueño).
  edit?: RowEdit
  // Sin `edit` se reserva su hueco (44 px) para alinear la cantidad con las filas que sí lo llevan; quien ya pone
  // ese hueco fuera de la fila (el «Quitar» de «Otra cosa») lo apaga para no reservarlo dos veces.
  reserveEditSlot?: boolean
}

// Una línea de lo que sale del stock: su nombre, de dónde saldría y la cantidad editable.
// En pantallas estrechas la cantidad baja de línea antes que partir las palabras del nombre.
export function LineRow(props: LineRowProps) {
  const { line, label = line.name, text, onChange, stock, invalid, byEye = false, culillo = null } = props
  const { onToggleCulillo, readOnly = false, edit, food, reserveEditSlot = true } = props
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  useRestoreFocus(edit?.removed ?? false, inputRef)
  const infoId = `${id}-info`
  const [showGrams, setShowGrams] = useState(false)
  const errorId = `${id}-error`
  const quantity = lineAmount(line, text)
  const shownLine = quantity === null ? line : { ...line, quantity }
  const unit = line.fieldUnit ?? null
  const shown = useShownUnit({
    food: readOnly || byEye || line.unit === 'servings' ? undefined : food,
    base: unit,
    text,
    onText: onChange,
  })
  // Lo «a ojo» solo llega aquí desde «Otra cosa»: su cantidad cuenta en los macros, pero no sale del stock.
  const allocation = byEye ? { text: BY_EYE, short: 0 } : allocationText(shownLine, stock)
  const forWhom = forWhomText(line.diners)
  // El culillo se calcula sobre lo propuesto: con otra cantidad escrita ni se ofrece ni se da por acabado.
  const asProposed = culillo !== null && quantity !== null && Math.abs(quantity - culillo.base) < 0.01
  // La cifra no se separa de su unidad al partir la línea.
  const culilloText = !asProposed ? null : culillo.used ? 'se acaba el envase' : `quedarían ${formatDecimal(culillo.grams)}\u00a0g`
  if (edit?.removed) {
    return (
      <li className="flex min-h-[52px] flex-wrap items-center justify-between gap-x-2 gap-y-1 py-1.5">
        <span className="min-w-0 flex-[1_1_5rem] text-[14.5px] font-[650] break-words text-muted-foreground line-through">{line.name}</span>
        <RemovedNote name={label} edit={edit} />
      </li>
    )
  }
  const word = unit ? unitLabel(unit, quantity === null ? 0 : quantity / unit.grams) : quantityLabel(line, shownLine.quantity)
  // La unidad casera de la receta en la nota cuando el campo va en gramos («No hay en casa · 1½ puñados»
  // junto al campo de 45 g), recalculada con lo escrito. Es la única duplicación que queda a propósito:
  // al editar en gramos hace falta ver a cuántos puñados equivale lo tecleado, y la cifra que manda es
  // la del campo (mejora 129 revisada el 21-12-2026; en solo lectura los gramos van tras «Ver gramos»).
  const household = !unit && quantity !== null && quantity > 0 ? (line.householdUnit ?? null) : null
  const householdQuarters = household ? roundToQuarter((quantity as number) / household.grams) : 0
  const householdText =
    household && householdQuarters >= 0.25 && Math.abs((quantity as number) - householdQuarters * household.grams) <= 0.06
      ? pluralizeUnit(householdQuarters, household.name)
      : null
  return (
    <li className={cn('flex min-h-[52px] flex-wrap gap-x-2 gap-y-1 py-1.5', readOnly ? 'items-center' : 'items-start')}>
      {/* Base mínima: si el nombre no cabe en 5rem junto a la cantidad, esta baja de línea en vez de partirlo. */}
      <div className="flex min-w-0 flex-[1_1_5rem] flex-col justify-center self-center">
        <span className="text-[14.5px] font-[650] break-words">{line.name}</span>
        <span id={infoId} className="text-label font-normal text-muted-foreground">
          {line.replaces ? `En vez de ${lowerFirst(line.replaces)} · ` : ''}
          {forWhom ? `${forWhom.charAt(0).toUpperCase()}${forWhom.slice(1)} · ` : ''}
          {allocation.short > 0 && allocation.text !== 'No hay en casa'
            ? `${allocation.text} · faltan ${formatDecimal(allocation.short)} ${quantityLabel(line, allocation.short)}`
            : allocation.text}
          {householdText ? ` · ${householdText}` : line.hint && !unit && allocation.short === 0 && !culillo?.used ? ` · ${line.hint}` : ''}
          {culilloText && <span className="tabular-nums"> · {culilloText}</span>}
        </span>
        {culillo && (culillo.used || asProposed) && (
          <Button type="button" variant="outline" className="mt-1 self-start" aria-describedby={infoId} onClick={onToggleCulillo}>
            {culillo.used ? 'Deshacer' : 'Usar todo'}
          </Button>
        )}
        {invalid && !readOnly && (
          <span id={errorId} className="text-label font-normal text-destructive">
            {line.unit === 'servings' ? BAD_SERVINGS : unit ? badUnits(line) : BAD_GRAMS}
          </span>
        )}
      </div>
      {readOnly ? null : edit ? <RowButtons name={label} edit={edit} /> : reserveEditSlot ? <span aria-hidden className="w-11 shrink-0" /> : null}
      <div className="ml-auto flex shrink-0 flex-col items-end gap-0.5">
        {readOnly ? (
          /* Solo se enseña: sin hueco de campo. En unidad casera los gramos se ven al pedirlos, en su sitio. */
          unit && quantity !== null && text !== '' ? (
            <button
              type="button"
              className="flex min-h-11 min-w-11 flex-col items-end justify-center tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
              onClick={() => setShowGrams((current) => !current)}
            >
              <span className="whitespace-nowrap">
                <span className="text-base font-[650]">{text}</span> <span className="text-label font-normal text-muted-foreground">{word}</span>
              </span>{' '}
              <span className={cn('text-label', showGrams ? 'font-normal text-muted-foreground' : 'font-[650] text-primary')}>
                {showGrams ? `= ${formatDecimal(quantity, 2)} g` : 'Ver gramos'}
              </span>{' '}
              <span className="sr-only">de {label}</span>
            </button>
          ) : (
            <span className="flex min-h-11 items-center gap-1 tabular-nums">
              <span className="text-base font-[650]">{text === '' ? '—' : text}</span>
              <span className="text-label font-normal text-muted-foreground">{word}</span>
            </span>
          )
        ) : (
          <AmountField
            ref={inputRef}
            shown={shown}
            fixed={{ label: word, grams: unit ? unit.grams : word === 'g' ? 1 : null }}
            text={text}
            onText={onChange}
            label={label}
            foodName={line.name}
            invalid={invalid}
            describedBy={cn(infoId, invalid && errorId)}
          />
        )}
      </div>
    </li>
  )
}
