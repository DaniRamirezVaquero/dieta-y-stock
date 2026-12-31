import { Info, Pencil, Plus, RefreshCw, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { Notice } from '@/components/Notice'
import { RowMenu } from '@/components/RowMenu'
import { SearchBox } from '@/components/SearchBox'
import { Button } from '@/components/ui/button'
import type { LightDinner } from '@/lib/compensationApply'
import type { DayView } from '@/lib/dayView'
import { formatDecimal } from '@/lib/decimal'
import type { Food } from '@/lib/foods'
import { lightMacros } from '@/lib/lightDinner'
import { dinnerUnit, editedDinner, FREE_SLACK_G, freeAmount } from '@/lib/lightDinnerEdit'
import { freeGrams } from '@/lib/lightDinnerStock'
import { amountText, gramsFromText } from '@/lib/mealUnits'
import { targetFit } from '@/lib/targetTolerance'
import { matchesQuery } from '@/lib/text'
import { cn } from '@/lib/utils'
import { AmountField } from './AmountField'
import { lineUnits } from './compensationView'
import { Body, Footer, Header } from './lightDinnerParts'
import { Quantity } from './Quantity'
import type { DinnerOption, LightChoice } from './useLightChoice'
import { useShownUnit } from './useShownUnit'

// El contenido de la hoja «Elige tu cena ligera» (issue 274): las opciones, cambiar la marcada y añadir alimentos, siempre
// con lo libre. Llega al abrirla (LightDinnerSheet.tsx).

export type DayAfter = { kcal: number; targetKcal: number; protein: number; targetProtein: number }

export type ContentProps = {
  choice: LightChoice
  // La casa sin lo que la persona no come.
  view: DayView
  dayAfter: (dinner: LightDinner) => DayAfter | null
  onClose: () => void
}

type Row = { foodId: string; text: string }
type Editing = { option: DinnerOption; rows: Row[] }

const kcal = (value: number) => formatDecimal(value, 0)
const DEFAULT_ADDED_G = 100

const rowText = (food: Food, grams: number) => amountText(grams, dinnerUnit(food))
const rowsOf = (view: DayView, dinner: LightDinner): Row[] =>
  dinner.items.flatMap((item) => {
    const food = view.catalog.foods.get(item.foodId)
    return food ? [{ foodId: food.id, text: rowText(food, item.grams) }] : []
  })

function Totals({ title, detail, day, label }: { title: string; detail: string; day: number; label: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 tabular-nums">
      <span className="flex min-w-0 flex-col">
        <span className="text-body font-[650]">{title}</span>
        <span className="text-label font-normal text-muted-foreground">{detail}</span>
      </span>
      <span className="flex flex-col items-end text-right">
        <span className="text-quantity whitespace-nowrap">
          {kcal(day)}
          <small className="text-label font-normal text-muted-foreground"> kcal</small>
        </span>
        <span className="text-label font-normal text-muted-foreground">{label}</span>
      </span>
    </div>
  )
}

const objective = ({ kcal: day, targetKcal }: DayAfter) =>
  targetFit(day, targetKcal) === 'above' ? `~${kcal(day - targetKcal)} por encima de ${kcal(targetKcal)}` : `objetivo ${kcal(targetKcal)}`

function ingredients(view: DayView, dinner: LightDinner) {
  return dinner.items.map((item, index) => {
    const { units, unitName } = lineUnits(view.catalog, item.foodId, item.grams)
    return (
      <span key={item.foodId}>
        {index > 0 && ' · '}
        {view.catalog.foods.get(item.foodId)?.name} <Quantity grams={item.grams} units={units} unitName={unitName} plain />
      </span>
    )
  })
}

function Group({
  title,
  options,
  view,
  marked,
  onMark,
  onEdit,
}: {
  title: string
  options: DinnerOption[]
  view: DayView
  marked: string | null
  onMark: (key: string) => void
  onEdit: (option: DinnerOption) => void
}) {
  if (options.length === 0) return null
  return (
    <fieldset className="flex min-w-0 flex-col gap-1">
      <legend className="px-3 pb-1 text-label text-muted-foreground">{title}</legend>
      {options.map((option) => {
        const checked = option.key === marked
        const macros = lightMacros(view, option.dinner.items)
        return (
          <div key={option.key} className={cn('rounded-inner px-3 py-2.5', checked && 'bg-secondary')}>
            <label className="flex min-h-11 cursor-pointer items-start gap-3">
              <input
                type="radio"
                name="cena-ligera"
                checked={checked}
                onChange={() => onMark(option.key)}
                className="mt-0.5 size-[22px] shrink-0 appearance-none rounded-full border-2 border-muted-foreground bg-card checked:border-[7px] checked:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
              />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5 break-words">
                <span className="text-body leading-snug font-[650]">{option.dinner.name}</span>
                {option.edited && <span className="text-label text-primary">Cambiada por ti</span>}
                <span className="text-label font-normal text-muted-foreground">{ingredients(view, option.dinner)}</span>
                <span className="text-label tabular-nums">
                  {kcal(macros.kcal)} kcal · {kcal(macros.protein)} g de proteína
                </span>
              </span>
            </label>
            {checked && (
              <Button type="button" variant="ghost" className="mt-1 -mb-1.5 ml-6 h-auto px-2 py-2 whitespace-normal text-primary" onClick={() => onEdit(option)}>
                <Pencil strokeWidth={1.9} aria-hidden />
                Cambiar cantidades o alimentos
              </Button>
            )}
          </div>
        )
      })}
    </fieldset>
  )
}

const overFree = (view: DayView, row: Row): number | null => {
  const food = view.catalog.foods.get(row.foodId)
  if (!food) return null
  const free = freeGrams(view, food)
  const grams = gramsFromText(row.text, dinnerUnit(food))
  return grams !== null && grams > free + FREE_SLACK_G ? free : null
}

function EditRow({ view, food, row, onText, onRemove }: { view: DayView; food: Food; row: Row; onText: (text: string) => void; onRemove: () => void }) {
  const base = dinnerUnit(food)
  const shown = useShownUnit({ food, base, text: row.text, onText })
  const free = freeGrams(view, food)
  const amount = freeAmount(food, free)
  const over = overFree(view, row) !== null
  const invalid = over || !((gramsFromText(row.text, base) ?? 0) > 0)
  const errorId = `cena-${food.id}-error`
  const max = amount && `${amount.value} ${amount.unit}`
  return (
    <li className="flex flex-col gap-1">
      <div className="flex items-start gap-2">
        <span className="flex min-h-11 min-w-0 flex-1 flex-col justify-center">
          <span className="text-body font-[650] break-words">{food.name}</span>
          <span className="text-label font-normal tabular-nums text-muted-foreground">
            {max === null ? 'hay en casa' : `${max} ${amount!.value === '1' ? 'libre' : 'libres'}`}
          </span>
        </span>
        <AmountField
          shown={shown}
          fixed={base ? { label: base.name, grams: base.grams } : { label: 'g', grams: 1 }}
          text={row.text}
          onText={onText}
          label={`Cantidad de ${food.name}`}
          foodName={food.name}
          invalid={invalid}
          describedBy={over ? errorId : undefined}
        />
        <RowMenu name={food.name} items={[{ label: 'Quitar', onSelect: onRemove }]} />
      </div>
      {over && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <p id={errorId} className="text-label tabular-nums text-destructive">
            {free < 1 || max === null ? 'No queda nada libre' : `Solo hay ${max} ${amount!.value === '1' ? 'libre' : 'libres'}`}
          </p>
          {free >= 1 && max !== null && (
            <Button type="button" variant="outline" onClick={() => onText(rowText(food, base ? Math.floor((free / base.grams) * 4 + 1e-9) * (base.grams / 4) : Math.floor(free)))}>
              Poner {max}
            </Button>
          )}
        </div>
      )}
    </li>
  )
}

function AddStep({ view, present, onPick }: { view: DayView; present: Set<string>; onPick: (food: Food) => void }) {
  const [query, setQuery] = useState('')
  const free = [...view.catalog.foods.values()]
    .filter((food) => !food.household && !present.has(food.id) && freeGrams(view, food) >= 1)
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
  const found = free.filter((food) => query.trim() === '' || matchesQuery(food.name, query))
  return (
    <>
      <SearchBox label="Buscar un alimento" value={query} onChange={setQuery} />
      <Body>
        {found.length === 0 && (
          <p className="px-2 text-body text-muted-foreground">
            {free.length === 0 ? 'No queda nada libre que añadir.' : `Sin resultados para «${query.trim()}»`}
          </p>
        )}
        <ul className="flex flex-col gap-1">
          {found.map((food) => {
            const unit = dinnerUnit(food)
            const amount = freeAmount(food, freeGrams(view, food))
            return (
              <li key={food.id}>
                <button
                  type="button"
                  onClick={() => onPick(food)}
                  className="flex min-h-12 w-full items-center gap-3 rounded-inner px-2 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
                >
                  <span className="flex min-w-0 flex-1 flex-col break-words">
                    <span className="text-body">{food.name}</span>
                    <span className="text-label font-normal tabular-nums text-muted-foreground">
                      {unit ? `${kcal((food.kcal * unit.grams) / 100)} kcal por ${unit.name}` : `${kcal(food.kcal)} kcal por 100 g`}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end tabular-nums">
                    <span className="text-quantity whitespace-nowrap">
                      {amount ? amount.value : 'Hay'}
                      {amount && <small className="text-label font-normal text-muted-foreground"> {amount.unit}</small>}
                    </span>
                    <span className="text-label font-normal text-muted-foreground">
                      {amount ? (amount.value === '1' ? 'libre' : 'libres') : 'en casa'}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </Body>
    </>
  )
}

// Se monta al abrir: la marcada y los pasos empiezan de cero cada vez.
export default function LightDinnerContent({ choice, view, dayAfter, onClose }: ContentProps) {
  const [marked, setMarked] = useState<string | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [adding, setAdding] = useState(false)
  const listed = [...choice.own, ...choice.built]
  const current = listed.find((option) => option.key === marked) ?? choice.selected

  if (editing && adding) {
    return (
      <>
        <Header title="Añadir alimento" subtitle="Solo sale lo que está libre en casa." onBack={() => setAdding(false)} />
        <AddStep
          view={view}
          present={new Set(editing.rows.map((row) => row.foodId))}
          onPick={(food) => {
            const unit = dinnerUnit(food)
            const free = freeGrams(view, food)
            const grams = unit ? Math.min(unit.grams, free) : Math.floor(Math.min(DEFAULT_ADDED_G, free))
            setEditing({ ...editing, rows: [...editing.rows, { foodId: food.id, text: rowText(food, grams) }] })
            setAdding(false)
          }}
        />
      </>
    )
  }

  if (editing) {
    const { option, rows } = editing
    const setRows = (next: Row[]) => setEditing({ option, rows: next })
    const amounts = rows.map((row) => {
      const food = view.catalog.foods.get(row.foodId)
      return { foodId: row.foodId, grams: (food && gramsFromText(row.text, dinnerUnit(food))) ?? 0 }
    })
    const valid = rows.length > 0 && amounts.every((item) => item.grams > 0) && rows.every((row) => overFree(view, row) === null)
    const result = editedDinner(view, option.origin, amounts)
    const macros = lightMacros(view, result.light.items)
    const day = valid ? dayAfter(result.light) : null
    return (
      <>
        <Header title="Cambiar la cena" subtitle="Solo con lo que está libre en casa." onBack={() => setEditing(null)} />
        <Body>
          <ul className="flex flex-col gap-3">
            {rows.map((row) => {
              const food = view.catalog.foods.get(row.foodId)
              return (
                food && (
                  <EditRow
                    key={row.foodId}
                    view={view}
                    food={food}
                    row={row}
                    onText={(text) => setRows(rows.map((item) => (item.foodId === row.foodId ? { ...item, text } : item)))}
                    onRemove={() => setRows(rows.filter((item) => item.foodId !== row.foodId))}
                  />
                )
              )
            })}
          </ul>
          <div className="flex flex-col items-start">
            <Button type="button" variant="ghost" className="text-primary" onClick={() => setAdding(true)}>
              <Plus strokeWidth={1.9} aria-hidden />
              Añadir alimento
            </Button>
            <Button type="button" variant="ghost" className="text-primary" onClick={() => setRows(rowsOf(view, option.origin))}>
              <RotateCcw strokeWidth={1.9} aria-hidden />
              Volver a la propuesta
            </Button>
          </div>
        </Body>
        <Footer>
          {day && (
            <Totals title={`Cena: ${kcal(macros.kcal)} kcal`} detail={`${kcal(macros.protein)} g de proteína`} day={day.kcal} label={`el día · objetivo ${kcal(day.targetKcal)}`} />
          )}
          <Button
            type="button"
            disabled={!valid}
            onClick={() => {
              choice.pick({ ...option, dinner: result.light, edited: result.edited })
              onClose()
            }}
          >
            Usar esta cena
          </Button>
        </Footer>
      </>
    )
  }

  const day = current && dayAfter(current.dinner)
  const group = { view, marked: current?.key ?? null, onMark: setMarked, onEdit: (option: DinnerOption) => setEditing({ option, rows: rowsOf(view, option.dinner) }) }
  return (
    <>
      <Header title="Elige tu cena ligera" subtitle="Con lo libre en casa hasta la compra del lunes." />
      <Body>
        <Group title="Tus cenas ligeras" options={choice.own} {...group} />
        <Group title="Montadas con lo de casa" options={choice.built} {...group} />
        {listed.length === 0 ? (
          <p className="text-body text-muted-foreground">Ya no queda ninguna cena ligera que quepa en lo libre.</p>
        ) : choice.exhausted ? (
          <div role="status">
            <Notice icon={Info} level="note" title="No hay más combinaciones" detail="Ya has visto todo lo que sale con lo libre. Puedes cambiar los alimentos de una." />
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => {
              const key = choice.more()
              if (key) setMarked(key)
            }}
          >
            <RefreshCw strokeWidth={1.9} aria-hidden />
            Móntame otra
          </Button>
        )}
      </Body>
      <Footer>
        {day && (
          <Totals title="El día queda en" detail={`proteína ${kcal(day.protein)} de ${kcal(day.targetProtein)} g`} day={day.kcal} label={objective(day)} />
        )}
        <Button
          type="button"
          disabled={!current}
          onClick={() => {
            if (current) choice.pick(current)
            onClose()
          }}
        >
          Elegir esta cena
        </Button>
      </Footer>
    </>
  )
}
