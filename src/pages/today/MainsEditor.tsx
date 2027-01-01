import { Equal, Plus } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Appear } from '@/components/Appear'
import { QuantityField } from '@/components/QuantityField'
import { SwapContent } from '@/components/SwapContent'
import { useCountUp } from '@/components/useCountUp'
import { Button } from '@/components/ui/button'
import { GRAMS_UNIT, type UnitChoice } from '@/lib/amountUnits'
import { isByEye, type Food } from '@/lib/foods'
import { formatDecimal } from '@/lib/decimal'
import { formatNumber } from '@/lib/nutrition'
import { pluralizeUnit } from '@/lib/text'
import { fieldUnit, gramsFromText, personGrams, unitLabel, type FieldUnit } from '@/lib/mealUnits'
import { PERSON_MAX_GRAMS } from '@/lib/amountLimits'
import { fieldMaximum, proposedText, unitWord, writtenGrams, type MainField } from '@/lib/mealMains'
import { cn } from '@/lib/utils'
import { lowerFirst } from '@/lib/foodExclusionsView'
import { AmountField } from './AmountField'
import { BigAmountNote } from './BigAmountNote'
import { FruitChips, type FruitChoices } from './FruitChips'
import { RemovedNote, RowButtons, useRestoreFocus, type RowEdit } from './RowActions'
import type { MainError } from './useMains'
import { useShownUnit } from './useShownUnit'

type KcalOnly = Exclude<NonNullable<MainField['kcalOnly']>, 'byEye'>

const KCAL_ONLY: Record<KcalOnly, string> = {
  batch: 'la tanda ya está hecha.',
  prepared: 'sale una ración ya preparada.',
}
// Lo «a ojo» (hay / no hay o por envases) nunca resta por la cantidad escrita. Marcado como acabado sí cambia el stock
// (se gasta un envase o pasa a «no hay»), así que entonces no se dice.
const BY_EYE = 'A ojo: no resta del stock'

type Props = {
  // De quién son, para el nombre de cada campo.
  name: string
  // Quien mira habla de sí: «Lo que comí».
  own: boolean
  // Dentro de un panel que ya se titula «Lo que comió X», el rótulo queda solo para lectores de pantalla.
  untitled?: boolean
  fields: MainField[]
  // El catálogo, para ofrecer las unidades caseras de cada alimento al escribir la cantidad.
  foods?: ReadonlyMap<string, Food>
  textOf: (field: MainField) => string | undefined
  error: MainError | null
  onText: (ingredientId: string, text: string) => void
  // Ya hay un aviso general de una cantidad mal escrita: el del campo no se repite a la vista.
  warned?: boolean
  // Quitar, cambiar o deshacer cada principal; sin él, los campos van como antes.
  editOf?: (field: MainField) => RowEdit
  // Qué fruta fue, si el principal es el genérico «Fruta» (mejora 45 (6)).
  fruitOf?: (field: MainField) => FruitChoices | undefined
  // Lo que esta persona añadió (o cambió por otra cosa) y «+ Añadir».
  added?: AddedRow[]
  // Lo «a ojo» de esta persona (hay / no hay o por envase): cuenta en sus kcal, no resta del stock.
  eye?: EyeRow[]
  // Issue 290: los alimentos sueltos de una opción sin plato, con sus gramos del plan o estimados.
  loose?: LooseRow[]
  onAdd?: () => void
  // Issue 299: lo que suma kcal sin fila propia.
  rest?: { names: string; kcal: number; edit: RowEdit }
  // Alimentos marcados como acabados en esta comida.
  finished?: ReadonlySet<string>
}

export type EyeRow = {
  key: string
  name: string
  text: string
  // La unidad de ración («rebanada», «aguacate») o null para gramos.
  unit: FieldUnit | null
  invalid: boolean
  onText: (text: string) => void
  // Quitarla o cambiarla por otro alimento.
  edit?: RowEdit
  // Qué fruta fue, si es el genérico «Fruta».
  fruit?: FruitChoices
}

// Un alimento suelto de la opción (issue 290): su cantidad es la línea de stock de esa persona y se
// corrige aquí; en «Revisar stock» esa línea solo se enseña.
export type LooseRow = {
  key: string
  // La línea de «Sale del stock» a la que se puede subir desde allí.
  lineKey: string
  name: string
  text: string
  invalid: boolean
  food?: Food
  // La unidad en que va el campo; null = en gramos.
  unit: FieldUnit | null
  // «A gusto en el plan · gramos estimados», si la cantidad no viene de la dieta.
  note: string | null
  onText: (text: string) => void
  edit: RowEdit
}

// Un alimento añadido o puesto en lugar de otro, con su cantidad en gramos.
export type AddedRow = {
  key: string
  name: string
  text: string
  invalid: boolean
  // Con sus unidades caseras, la cantidad se puede escribir en ellas.
  food?: Food
  // «en lugar de boniato · = mismo hidrato», si sustituye a otro.
  note: string | null
  onText: (text: string) => void
  onRemove: () => void
  onSwap: () => void
  // Los gramos de lo escrito; null si no valen.
  grams?: number | null
  // Igualar lo que falta de una principal (issue 303); `plain` es con lo que entró.
  match?: { grams: number; plain: number; action: string; note: string }
}

const noteText = (reason: KcalOnly, own: boolean) =>
  `Solo cuenta para ${own ? 'tus' : 'sus'} kcal: ${KCAL_ONLY[reason]}`

type RowProps = Pick<Props, 'name' | 'onText' | 'warned'> & {
  edit: RowEdit | undefined
  fruit: FruitChoices | undefined
  field: MainField
  food: Food | undefined
  text: string | undefined
  // El aviso propio de este campo, y el id del que comparte con los demás.
  note: string | null
  sharedNoteId: string | undefined
  // Es «a ojo» y se dice bajo el nombre.
  byEye: boolean
}

// Como en «Sale del stock», la cantidad baja de línea antes que partir las palabras del nombre.
function MainRow({ name, field, food, fruit, text, onText, warned, note, sharedNoteId, byEye, edit }: RowProps) {
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  useRestoreFocus(edit?.removed ?? false, inputRef)
  const noteId = `${id}-note`
  const errorId = `${id}-error`
  const byEyeId = `${id}-eye`
  const grams = writtenGrams(field, text)
  const invalid = grams === null
  const count = field.unit && grams !== null ? grams / field.unit.grams : 0
  const maximum = fieldMaximum(field)
  const noteIds = cn(byEye && byEyeId, note && noteId, sharedNoteId)
  const proposed = proposedText(field)
  const shown = useShownUnit({ food, base: field.unit, text: text ?? proposed, onText: (next) => onText(field.ingredientId, next) })
  const proposedWord = unitWord(field, Number(proposed.replace(',', '.')))
  // Corregida (o a medio escribir): se ofrece volver a la cifra del plan.
  const edited = text !== undefined && text.trim() !== proposed
  if (edit?.removed) {
    return (
      <li data-main-line={field.lineKey ?? undefined} className="flex min-h-[52px] flex-wrap items-center justify-between gap-x-2 gap-y-1 py-1.5">
        <span className="min-w-0 flex-[1_1_5rem] text-[14.5px] font-[650] break-words text-muted-foreground line-through">{field.name}</span>
        <RemovedNote name={`${field.name} · ${name}`} edit={edit} />
      </li>
    )
  }
  const word = unitWord(field, count)
  return (
    <li data-main-line={field.lineKey ?? undefined} className="flex min-h-[52px] flex-col justify-center gap-1 py-1.5">
      <div className="flex items-center gap-2">
        <RowName
          htmlFor={id}
          name={field.name}
          byEyeId={byEye ? byEyeId : undefined}
          instead={field.replaces ? `En vez de ${lowerFirst(field.replaces)}` : undefined}
        />
        {edit && <RowButtons name={`${field.name} · ${name}`} edit={edit} />}
        <AmountField
          ref={inputRef}
          id={id}
          shown={shown}
          fixed={{ label: word, grams: field.unit ? field.unit.grams : word === 'g' ? 1 : null }}
          text={text ?? proposed}
          onText={(next) => onText(field.ingredientId, next)}
          label={`${field.name} · ${name}`}
          foodName={field.name}
          invalid={invalid}
          describedBy={cn(noteIds, invalid && errorId)}
          selectOnFocus
        />
      </div>
      {fruit && !edit?.removed && <FruitChips choices={fruit} label={`${field.name} · ${name}`} />}
      {edited && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-11 self-start px-2 text-label text-primary hover:text-primary"
          aria-label={`Volver a lo propuesto de ${field.name}: ${proposed} ${proposedWord}`}
          onClick={() => onText(field.ingredientId, proposed)}
        >
          Volver a {proposed} {proposedWord}
        </Button>
      )}
      {note && (
        <span id={noteId} className="text-label font-normal text-muted-foreground">
          {note}
        </span>
      )}
      {invalid && (
        <span id={errorId} className={cn('text-label font-normal text-destructive', warned && 'sr-only')}>
          De 0 a {formatDecimal(maximum, 0)} {unitWord(field, maximum).toLowerCase()}.
        </span>
      )}
      <BigAmountNote grams={grams} />
    </li>
  )
}

// Lo que de verdad comió una persona de sus principales, cada una con la cantidad propuesta.
export function MainsEditor({ name, own, untitled = false, fields, foods, textOf, error, onText, editOf, fruitOf, added = [], eye = [], loose = [], rest, onAdd, finished }: Props) {
  const titleId = useId()
  const ref = useRef<HTMLDivElement>(null)
  // Lo añadido después de montar se abre en altura; lo que ya estaba, no.
  const [initialAdded] = useState(() => new Set(added.map((item) => item.key)))

  useEffect(() => {
    if (!error) return
    const target = ref.current?.querySelector<HTMLElement>('input[aria-invalid="true"]')
    target?.focus()
    target?.scrollIntoView?.({ block: 'center' })
  }, [error])

  if (fields.length === 0 && added.length === 0 && eye.length === 0 && loose.length === 0 && !rest && !onAdd) return null
  // El aviso general nombra solo la primera cantidad mal escrita: las demás conservan el suyo a la vista.
  const firstBad = error ? fields.find((field) => writtenGrams(field, textOf(field)) === null)?.ingredientId : undefined
  // Si todas solo cuentan en los macros por lo mismo, se dice una vez debajo.
  const reasonOf = (field: MainField): KcalOnly | null => (field.kcalOnly === 'byEye' ? null : field.kcalOnly)
  const first = fields[0] ? reasonOf(fields[0]) : null
  const shared = first !== null && fields.every((field) => reasonOf(field) === first) ? first : null
  const sharedId = `${titleId}-note`
  // Sin nada que enseñar queda solo «Añadir alimento»: un rótulo sin filas parece que no ha cargado.
  const hasRows = fields.length + added.length + eye.length + loose.length + (rest ? 1 : 0) > 0
  return (
    <div ref={ref} className="flex flex-col gap-1.5">
      {hasRows && (
        <p id={titleId} className={untitled ? 'sr-only' : 'text-label text-muted-foreground'}>
          {own ? 'Lo que comí' : 'Lo que comió'}
        </p>
      )}
      {fields.length > 0 && (
        <ul className="flex flex-col divide-y divide-border" aria-labelledby={titleId}>
          {fields.map((field) => {
            const reason = reasonOf(field)
            return (
              <MainRow
                key={field.ingredientId}
                name={name}
                field={field}
                food={foods?.get(field.foodId)}
                text={textOf(field)}
                onText={onText}
                edit={editOf?.(field)}
                fruit={fruitOf?.(field)}
                warned={field.ingredientId === firstBad}
                note={shared || !reason ? null : noteText(reason, own)}
                sharedNoteId={shared ? sharedId : undefined}
                byEye={field.kcalOnly === 'byEye' && !finished?.has(field.foodId)}
              />
            )
          })}
        </ul>
      )}
      {loose.length > 0 && (
        <ul className="flex flex-col divide-y divide-border" aria-labelledby={titleId}>
          {loose.map((item) => (
            <LooseRowView key={item.key} item={item} name={name} />
          ))}
        </ul>
      )}
      {eye.length > 0 && (
        <ul className="flex flex-col divide-y divide-border" aria-label={`A ojo${own ? '' : ` de ${name}`}`}>
          {eye.map((item) => (
            <EyeRowView key={item.key} item={item} name={name} byEye={!finished?.has(item.key)} />
          ))}
        </ul>
      )}
      {rest && (
        <div className="flex min-h-[52px] flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-border py-1.5">
          <div className="flex min-w-0 flex-[1_1_7rem] flex-col">
            <span className={cn('text-[14.5px] font-[650]', rest.edit.removed && 'text-muted-foreground line-through')}>Resto del plato</span>
            <span className="text-label font-normal break-words tabular-nums text-muted-foreground">
              {rest.edit.removed ? rest.names : `≈ ${formatDecimal(rest.kcal, 0)} kcal · ${rest.names}`}
            </span>
          </div>
          {rest.edit.removed ? (
            <RemovedNote name={`Resto del plato · ${name}`} edit={rest.edit} />
          ) : (
            <RowButtons name={`Resto del plato · ${name}`} edit={rest.edit} />
          )}
        </div>
      )}
      {added.length > 0 && (
        <ul className="flex flex-col divide-y divide-border" aria-label={`Añadido${own ? '' : ` por ${name}`}`}>
          {added.map((item) => (
            <AddedRowView key={item.key} item={item} name={name} finished={finished} enter={!initialAdded.has(item.key)} />
          ))}
        </ul>
      )}
      {onAdd && (
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-2 self-start text-body font-[650] text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
          onClick={onAdd}
        >
          <Plus className="size-5" strokeWidth={1.9} aria-hidden />
          Añadir alimento<span className="sr-only">{own ? '' : ` a lo de ${name}`}</span>
        </button>
      )}
      {shared && (
        <p id={sharedId} className="text-label font-normal text-muted-foreground">
          {noteText(shared, own)}
        </p>
      )}
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error.message}
        </p>
      )}
    </div>
  )
}

// El nombre de una fila y, si es «a ojo», debajo que no resta.
function RowName({ htmlFor, name, byEyeId, instead }: { htmlFor: string; name: string; byEyeId: string | undefined; instead?: string }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <label htmlFor={htmlFor} className="text-[14.5px] font-[650] break-words">
        {name}
      </label>
      {instead && <span className="text-label font-normal break-words text-muted-foreground">{instead}</span>}
      {byEyeId && (
        <span id={byEyeId} className="text-label font-normal text-muted-foreground">
          {BY_EYE}
        </span>
      )}
    </div>
  )
}

function LooseRowView({ item, name }: { item: LooseRow; name: string }) {
  const id = useId()
  const noteId = `${id}-note`
  const errorId = `${id}-error`
  const inputRef = useRef<HTMLInputElement>(null)
  useRestoreFocus(item.edit.removed, inputRef)
  const label = `${item.name} · ${name}`
  const grams = personGrams(item.text, item.unit)
  const count = item.unit && grams !== null ? grams / item.unit.grams : 0
  const shown = useShownUnit({ food: item.food, base: item.unit, text: item.text, onText: item.onText })
  if (item.edit.removed) {
    return (
      <li data-main-line={item.lineKey} className="flex min-h-[52px] flex-wrap items-center justify-between gap-x-2 gap-y-1 py-1.5">
        <span className="min-w-0 flex-[1_1_5rem] text-[14.5px] font-[650] break-words text-muted-foreground line-through">{item.name}</span>
        <RemovedNote name={label} edit={item.edit} />
      </li>
    )
  }
  return (
    <li data-main-line={item.lineKey} className="flex min-h-[52px] flex-col justify-center gap-1 py-1.5">
      <div className="flex items-center gap-2">
        <RowName htmlFor={id} name={item.name} byEyeId={undefined} />
        <RowButtons name={label} edit={item.edit} />
        <AmountField
          ref={inputRef}
          id={id}
          shown={shown}
          fixed={{ label: unitLabel(item.unit, count), grams: item.unit ? item.unit.grams : 1 }}
          text={item.text}
          onText={item.onText}
          label={label}
          foodName={item.name}
          invalid={item.invalid}
          describedBy={cn(item.note && noteId, item.invalid && errorId)}
          selectOnFocus
        />
      </div>
      {item.note && (
        <span id={noteId} className="text-label font-normal text-muted-foreground">
          {item.note}
        </span>
      )}
      {item.invalid && (
        <span id={errorId} className="text-label font-normal text-destructive">
          De 0 a {formatDecimal(PERSON_MAX_GRAMS, 0)} g.
        </span>
      )}
      <BigAmountNote grams={grams} />
    </li>
  )
}

function AddedRowView({ item, name, finished, enter }: { item: AddedRow; name: string; finished?: ReadonlySet<string>; enter: boolean }) {
  const id = useId()
  const noteId = `${id}-note`
  const byEyeId = `${id}-eye`
  const byEye = item.food !== undefined && isByEye(item.food) && !finished?.has(item.food.id)
  const label = `${item.name} · ${name}`
  // Añadido en piezas enteras o en ¼ de la unidad de ración, empieza en ellas (una fruta cambiada, 1 pieza).
  const [prefer] = useState(() => (item.food ? fieldUnit(item.food, gramsFromText(item.text, null) ?? 0) : null))
  const shown = useShownUnit({ food: item.food, base: null, text: item.text, onText: item.onText, prefer })
  // Al igualar o volver, la cantidad cuenta desde la que se ve. Escribir a mano corta la cuenta.
  const grams = item.grams ?? 0
  const counted = useCountUp(grams, { fromZero: false, ms: 300 })
  const [target, setTarget] = useState<number | null>(null)
  if (target !== null && (counted === target || grams !== target)) setTarget(null)
  const counting = target !== null && counted !== target
  const inGrams = shown.unit.key === GRAMS_UNIT.key
  const countText = counting ? formatNumber(Math.round(counted / (inGrams ? 1 : shown.unit.grams))) : null
  const onText = (text: string) => {
    setTarget(null)
    item.onText(text)
  }
  const field = countText === null ? shown : { ...shown, value: countText }
  // El foco pasa de «Igualar…» a «Volver a…» y al revés.
  const focusNext = useRef<'match' | 'back' | null>(null)
  const focusWhen = (wanted: 'match' | 'back') => (element: HTMLButtonElement | null) => {
    if (element && focusNext.current === wanted) {
      focusNext.current = null
      element.focus()
    }
  }
  const apply = (next: number, then: 'match' | 'back') => {
    focusNext.current = then
    onText(formatNumber(next, 2))
    setTarget(next)
  }
  const { match } = item
  const matched = match !== undefined && Math.abs(grams - match.grams) < 0.05
  const amount = (value: number) =>
    inGrams ? `${formatDecimal(value, 0)} g` : pluralizeUnit(value / shown.unit.grams, shown.unit.label)
  const back = match && (inGrams ? amount(match.plain) : formatNumber(match.plain / shown.unit.grams, 2))
  return (
    // El hueco lateral es para que el anillo de foco no se corte al abrirse.
    <li>
      <Appear show slow enter={enter} className="-mx-1" innerClassName="flex min-h-[52px] flex-col justify-center gap-1 px-1 py-1.5">
      <div className="flex items-center gap-2">
        <RowName htmlFor={id} name={item.name} byEyeId={byEye ? byEyeId : undefined} />
        <RowButtons
          name={label}
          edit={{ removed: false, swappedBy: null, onRemove: item.onRemove, onRestore: item.onRemove, onSwap: item.onSwap }}
        />
        <AmountField
          id={id}
          shown={field}
          fixed={{ label: 'g', grams: 1 }}
          text={countText ?? item.text}
          onText={onText}
          label={label}
          foodName={item.name}
          invalid={item.invalid}
          describedBy={cn(byEye && byEyeId, item.note && noteId)}
          selectOnFocus
        />
      </div>
      {item.note && (
        <span id={noteId} className="text-label font-normal text-muted-foreground">
          {item.note}
        </span>
      )}
      {item.invalid && (
        <span className="text-label font-normal text-destructive">De 0 a {formatDecimal(PERSON_MAX_GRAMS, 0)} g.</span>
      )}
      <BigAmountNote grams={personGrams(item.text, null)} />
      {match && (
        <SwapContent swapKey={matched ? 'note' : 'button'}>
          {matched ? (
            <span className="flex min-h-11 items-center justify-between gap-2">
              <span role="status" className="min-w-0 flex-1 text-label font-normal break-words text-muted-foreground">
                {match.note}
              </span>
              <Button
                ref={focusWhen('back')}
                type="button"
                variant="ghost"
                className="shrink-0 px-2 text-primary hover:text-primary"
                onClick={() => apply(match.plain, 'match')}
              >
                Volver a {back}
              </Button>
            </span>
          ) : (
            <Button
              ref={focusWhen('match')}
              type="button"
              variant="outline"
              className="h-auto min-h-11 w-full py-2 whitespace-normal tabular-nums"
              onClick={() => apply(match.grams, 'back')}
            >
              <Equal strokeWidth={1.9} aria-hidden />
              <span className="min-w-0 break-words">
                {match.action} · {amount(match.grams)}
              </span>
            </Button>
          )}
        </SwapContent>
      )}
      </Appear>
    </li>
  )
}

function EyeRowView({ item, name, byEye }: { item: EyeRow; name: string; byEye: boolean }) {
  const id = useId()
  const byEyeId = `${id}-eye`
  const grams = personGrams(item.text, item.unit)
  const count = item.unit && grams !== null ? grams / item.unit.grams : 0
  const eyeUnit: UnitChoice = item.unit ? { key: 'eye-unit', label: unitLabel(item.unit, count), grams: item.unit.grams } : GRAMS_UNIT
  if (item.edit?.removed) {
    return (
      <li className="flex min-h-[52px] flex-wrap items-center justify-between gap-x-2 gap-y-1 py-1.5">
        <span className="min-w-0 flex-[1_1_5rem] text-[14.5px] font-[650] break-words text-muted-foreground line-through">{item.name}</span>
        <RemovedNote name={`${item.name} · ${name}`} edit={item.edit} />
      </li>
    )
  }
  return (
    <li className="flex min-h-[52px] flex-col justify-center gap-1 py-1.5">
      <div className="flex items-center gap-2">
        <RowName htmlFor={id} name={item.name} byEyeId={byEye ? byEyeId : undefined} />
        {item.edit && <RowButtons name={`${item.name} · ${name}`} edit={item.edit} />}
        <QuantityField
          id={id}
          inputLabel={`${item.name} · ${name}`}
          describedBy={byEye ? byEyeId : undefined}
          foodName={item.name}
          invalid={item.invalid}
          selectOnFocus
          hideAmount={false}
          unit={eyeUnit}
          units={[eyeUnit]}
          grams={item.unit ? grams : null}
          value={item.text}
          onChange={item.onText}
        />
      </div>
      {item.fruit && <FruitChips choices={item.fruit} label={`${item.name} · ${name}`} />}
      {item.invalid && <span className="text-label font-normal text-destructive">De 0 a {formatDecimal(PERSON_MAX_GRAMS, 0)} g.</span>}
      <BigAmountNote grams={grams} />
    </li>
  )
}
