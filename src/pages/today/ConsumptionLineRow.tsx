import { useId, useRef } from 'react'
import { Button } from '@/components/ui/button'
import type { Food } from '@/lib/foods'
import { formatDecimal } from '@/lib/decimal'
import { forWhomText } from '@/lib/mealConfirmationText'
import { allocationText } from '@/lib/mealAllocation'
import { MAX_GRAMS, MAX_SERVINGS, quantityLabel, type ProposalLine } from '@/lib/mealConsumption'
import { lineAmount, unitLabel } from '@/lib/mealUnits'
import { cn } from '@/lib/utils'
import { AmountField } from './AmountField'
import { RemovedNote, RowButtons, useRestoreFocus, type RowEdit } from './RowActions'
import { UnitPicker } from './UnitPicker'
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
}

// Una línea de lo que sale del stock: su nombre, de dónde saldría y la cantidad editable.
// En pantallas estrechas la cantidad baja de línea antes que partir las palabras del nombre.
export function LineRow(props: LineRowProps) {
  const { line, label = line.name, text, onChange, stock, invalid, byEye = false, culillo = null } = props
  const { onToggleCulillo, readOnly = false, edit, food } = props
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  useRestoreFocus(edit?.removed ?? false, inputRef)
  const infoId = `${id}-info`
  const unitId = `${id}-unit`
  const errorId = `${id}-error`
  const gramsId = `${id}-grams`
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
  return (
    <li className="flex min-h-[52px] items-start gap-2 py-1.5">
      <div className="flex min-w-0 flex-1 flex-col justify-center self-center">
        <span className="text-[14.5px] font-[650] break-words">{line.name}</span>
        <span id={infoId} className="text-label font-normal text-muted-foreground">
          {forWhom ? `${forWhom.charAt(0).toUpperCase()}${forWhom.slice(1)} · ` : ''}
          {allocation.short > 0 && allocation.text !== 'No hay en casa'
            ? `${allocation.text} · faltan ${formatDecimal(allocation.short)} ${quantityLabel(line, allocation.short)}`
            : allocation.text}
          {line.hint && !unit && allocation.short === 0 && !culillo?.used ? ` · ${line.hint}` : ''}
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
      {edit ? <RowButtons name={label} edit={edit} /> : <span aria-hidden className="w-11 shrink-0" />}
      <div className="flex shrink-0 flex-col items-end gap-0.5">
        {readOnly ? (
          // El mismo hueco que el campo, para que las cifras queden alineadas.
          <span className="flex min-h-11 w-[92px] items-center justify-end gap-1 pr-3 tabular-nums">
            <span className="text-base font-[650]">{text === '' ? '—' : text}</span>
            <span id={unitId} className="text-label font-normal text-muted-foreground">{word}</span>
          </span>
        ) : (
          <>
            <AmountField
              ref={inputRef}
              label={label}
              invalid={invalid}
              describedBy={cn(infoId, unitId, (shown.hasSelect ? shown.grams !== null : unit && quantity !== null) && gramsId, invalid && errorId)}
              unit={shown.hasSelect ? (shown.unit.key === 'g' ? 'g' : undefined) : word === 'g' ? 'g' : undefined}
              value={shown.hasSelect ? shown.value : text}
              onChange={shown.hasSelect ? shown.onChange : onChange}
            />
            {shown.hasSelect ? (
              <>
                <UnitPicker shown={shown} label={label} gramsId={gramsId} />
                <span id={unitId} className="sr-only">{shown.unit.label}</span>
              </>
            ) : word === 'g' ? (
              <span id={unitId} className="sr-only">g</span>
            ) : (
              <span className="flex items-center gap-1 text-label font-normal tabular-nums text-muted-foreground">
                <span id={unitId}>{word}</span>
                {unit && quantity !== null && (
                  <>
                    <span aria-hidden>·</span>
                    <span id={gramsId}>= {formatDecimal(quantity)} g</span>
                  </>
                )}
              </span>
            )}
          </>
        )}
        {!shown.hasSelect && unit && quantity !== null && word === 'g' && (
          <span id={gramsId} className="sr-only">
            = {formatDecimal(quantity)} g
          </span>
        )}
      </div>
    </li>
  )
}
