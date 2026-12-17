import { Plus } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Food } from '@/lib/foods'
import { formatDecimal } from '@/lib/decimal'
import { fieldUnit, gramsFromText, unitLabel, type FieldUnit } from '@/lib/mealUnits'
import { MAX_GRAMS } from '@/lib/mealConsumption'
import { fieldMaximum, proposedText, unitWord, writtenGrams, type MainField } from '@/lib/mealMains'
import { cn } from '@/lib/utils'
import { AmountField } from './AmountField'
import { FruitChips, type FruitChoices } from './FruitChips'
import { RemovedNote, RowButtons, useRestoreFocus, type RowEdit } from './RowActions'
import { UnitPicker } from './UnitPicker'
import type { MainError } from './useMains'
import { useShownUnit } from './useShownUnit'

const KCAL_ONLY: Record<NonNullable<MainField['kcalOnly']>, string> = {
  batch: 'la tanda ya está hecha.',
  prepared: 'sale una ración ya preparada.',
  byEye: 'va «a ojo».',
}

type Props = {
  // De quién son, para el nombre de cada campo.
  name: string
  // Quien mira habla de sí: «Lo que comí».
  own: boolean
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
  onAdd?: () => void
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
}

const noteText = (reason: NonNullable<MainField['kcalOnly']>, own: boolean) =>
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
}

// Como en «Sale del stock», la cantidad baja de línea antes que partir las palabras del nombre.
function MainRow({ name, field, food, fruit, text, onText, warned, note, sharedNoteId, edit }: RowProps) {
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  useRestoreFocus(edit?.removed ?? false, inputRef)
  const unitId = `${id}-unit`
  const gramsId = `${id}-grams`
  const noteId = `${id}-note`
  const errorId = `${id}-error`
  const grams = writtenGrams(field, text)
  const invalid = grams === null
  const count = field.unit && grams !== null ? grams / field.unit.grams : 0
  const maximum = fieldMaximum(field)
  const noteIds = cn(note && noteId, sharedNoteId)
  const proposed = proposedText(field)
  const shown = useShownUnit({ food, base: field.unit, text: text ?? proposed, onText: (next) => onText(field.ingredientId, next) })
  const proposedWord = unitWord(field, Number(proposed.replace(',', '.')))
  // Corregida (o a medio escribir): se ofrece volver a la cifra del plan.
  const edited = text !== undefined && text.trim() !== proposed
  if (edit?.removed) {
    return (
      <li className="flex min-h-[52px] flex-wrap items-center justify-between gap-x-2 gap-y-1 py-1.5">
        <span className="min-w-0 flex-[1_1_5rem] text-[14.5px] font-[650] break-words text-muted-foreground line-through">{field.name}</span>
        <RemovedNote name={`${field.name} · ${name}`} edit={edit} />
      </li>
    )
  }
  const word = unitWord(field, count)
  return (
    <li className="flex min-h-[52px] flex-col justify-center gap-1 py-1.5">
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="min-w-0 flex-1 text-[14.5px] font-[650] break-words">
          {field.name}
        </label>
        {edit && <RowButtons name={`${field.name} · ${name}`} edit={edit} />}
        <div className="flex shrink-0 flex-col items-end gap-0.5">
          <AmountField
            ref={inputRef}
            id={id}
            label={`${field.name} · ${name}`}
            invalid={invalid}
            describedBy={cn(unitId, field.unit && !invalid && gramsId, noteIds, invalid && errorId)}
            unit={shown.hasSelect ? (shown.unit.key === 'g' ? 'g' : undefined) : word === 'g' ? 'g' : undefined}
            selectOnFocus
            value={shown.hasSelect ? shown.value : (text ?? proposed)}
            onChange={shown.hasSelect ? shown.onChange : (next) => onText(field.ingredientId, next)}
          />
          {shown.hasSelect ? (
            <>
              <UnitPicker shown={shown} label={`${field.name} · ${name}`} gramsId={gramsId} />
              <span id={unitId} className="sr-only">{shown.unit.label}</span>
            </>
          ) : (
            <>
              {word !== 'g' && (
                <span className="flex items-center gap-1 text-label font-normal tabular-nums text-muted-foreground">
                  <span id={unitId}>{word}</span>
                  {field.unit && !invalid && (
                    <>
                      <span aria-hidden>·</span>
                      <span id={gramsId}>{formatDecimal(grams)} g</span>
                    </>
                  )}
                </span>
              )}
              {word === 'g' && <span id={unitId} className="sr-only">g</span>}
            </>
          )}
        </div>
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
      {!shown.hasSelect && field.unit && !invalid && word === 'g' && (
        <span id={gramsId} className="sr-only">
          {formatDecimal(grams)} g
        </span>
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
    </li>
  )
}

// Lo que de verdad comió una persona de sus principales, cada una con la cantidad propuesta.
export function MainsEditor({ name, own, fields, foods, textOf, error, onText, editOf, fruitOf, added = [], eye = [], onAdd }: Props) {
  const titleId = useId()
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!error) return
    const target = ref.current?.querySelector<HTMLElement>('input[aria-invalid="true"]')
    target?.focus()
    target?.scrollIntoView?.({ block: 'center' })
  }, [error])

  if (fields.length === 0 && added.length === 0 && eye.length === 0 && !onAdd) return null
  // El aviso general nombra solo la primera cantidad mal escrita: las demás conservan el suyo a la vista.
  const firstBad = error ? fields.find((field) => writtenGrams(field, textOf(field)) === null)?.ingredientId : undefined
  // Si todas solo cuentan en los macros por lo mismo, se dice una vez debajo.
  const first = fields[0]?.kcalOnly ?? null
  const shared = first !== null && fields.every((field) => field.kcalOnly === first) ? first : null
  const sharedId = `${titleId}-note`
  // Sin nada que enseñar queda solo «Añadir alimento»: un rótulo sin filas parece que no ha cargado.
  const hasRows = fields.length + added.length + eye.length > 0
  return (
    <div ref={ref} className="flex flex-col gap-1.5">
      {hasRows && (
        <p id={titleId} className="text-label text-muted-foreground">
          {own ? 'Lo que comí' : 'Lo que comió'}
        </p>
      )}
      {fields.length > 0 && (
        <ul className="flex flex-col divide-y divide-border" aria-labelledby={titleId}>
          {fields.map((field) => (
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
              note={shared || !field.kcalOnly ? null : noteText(field.kcalOnly, own)}
              sharedNoteId={shared ? sharedId : undefined}
            />
          ))}
        </ul>
      )}
      {eye.length > 0 && (
        <ul className="flex flex-col divide-y divide-border" aria-label={`A ojo${own ? '' : ` de ${name}`}`}>
          {eye.map((item) => (
            <EyeRowView key={item.key} item={item} name={name} />
          ))}
        </ul>
      )}
      {added.length > 0 && (
        <ul className="flex flex-col divide-y divide-border" aria-label={`Añadido${own ? '' : ` por ${name}`}`}>
          {added.map((item) => (
            <AddedRowView key={item.key} item={item} name={name} />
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

function AddedRowView({ item, name }: { item: AddedRow; name: string }) {
  const id = useId()
  const noteId = `${id}-note`
  const gramsId = `${id}-grams`
  const label = `${item.name} · ${name}`
  // Añadido en piezas enteras o en ¼ de la unidad de ración, empieza en ellas (una fruta cambiada, 1 pieza).
  const [prefer] = useState(() => (item.food ? fieldUnit(item.food, gramsFromText(item.text, null) ?? 0) : null))
  const shown = useShownUnit({ food: item.food, base: null, text: item.text, onText: item.onText, prefer })
  return (
    <li className="flex min-h-[52px] flex-col justify-center gap-1 py-1.5">
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="min-w-0 flex-1 text-[14.5px] font-[650] break-words">
          {item.name}
        </label>
        <RowButtons
          name={label}
          edit={{ removed: false, swappedBy: null, onRemove: item.onRemove, onRestore: item.onRemove, onSwap: item.onSwap }}
        />
        <div className="flex shrink-0 flex-col items-end gap-0.5">
          <AmountField
            id={id}
            label={label}
            unit={shown.unit.key === 'g' ? 'g' : undefined}
            invalid={item.invalid}
            describedBy={cn(item.note && noteId, shown.hasSelect && shown.unit.key !== 'g' && shown.grams !== null && gramsId)}
            selectOnFocus
            value={shown.value}
            onChange={shown.onChange}
          />
          {shown.hasSelect && <UnitPicker shown={shown} label={label} gramsId={gramsId} />}
        </div>
      </div>
      {item.note && (
        <span id={noteId} className="text-label font-normal text-muted-foreground">
          {item.note}
        </span>
      )}
      {item.invalid && (
        <span className="text-label font-normal text-destructive">De 0 a {formatDecimal(MAX_GRAMS, 0)} g.</span>
      )}
    </li>
  )
}

function EyeRowView({ item, name }: { item: EyeRow; name: string }) {
  const id = useId()
  const grams = gramsFromText(item.text, item.unit)
  const count = item.unit && grams !== null ? grams / item.unit.grams : 0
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
        <label htmlFor={id} className="min-w-0 flex-1 text-[14.5px] font-[650] break-words">
          {item.name}
        </label>
        {item.edit && <RowButtons name={`${item.name} · ${name}`} edit={item.edit} />}
        <div className="flex shrink-0 flex-col items-end gap-0.5">
          <AmountField
            id={id}
            label={`${item.name} · ${name}`}
            invalid={item.invalid}
            unit={item.unit ? undefined : 'g'}
            selectOnFocus
            value={item.text}
            onChange={item.onText}
          />
          {item.unit && (
            <span className="text-label font-normal tabular-nums text-muted-foreground">
              {unitLabel(item.unit, count)}
              {grams !== null && ` · ${formatDecimal(grams)} g`}
            </span>
          )}
        </div>
      </div>
      {item.fruit && <FruitChips choices={item.fruit} label={`${item.name} · ${name}`} />}
      {item.invalid && <span className="text-label font-normal text-destructive">De 0 a {formatDecimal(MAX_GRAMS, 0)} g.</span>}
    </li>
  )
}
