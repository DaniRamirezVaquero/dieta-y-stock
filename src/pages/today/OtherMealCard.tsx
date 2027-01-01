import { X } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'
import { FoodSearchSelect } from '@/components/FoodSearchSelect'
import { SEARCH_SELECT_TRIGGER } from '@/components/SearchSelect'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { formatDecimal } from '@/lib/decimal'
import { isByEye, type Food } from '@/lib/foods'
import { allocationText } from '@/lib/mealAllocation'
import type { ProposalLine } from '@/lib/mealConsumption'
import { invalidOtherKeys, otherFoodGroup, type OtherChoices, type OtherItem } from '@/lib/mealOther'
import { formatNumber } from '@/lib/nutrition'
import type { FoodPrefill } from '@/lib/productDraft'
import { cn } from '@/lib/utils'
import { LineRow } from './ConsumptionLineRow'
import { ShortNotice } from './ShortNotice'
import type { DayPerson, DayView } from './useDayPortions'
import type { OtherError, Removed } from './useOtherMeal'

type Props = {
  // Dentro de la tarjeta de su persona: sin tarjeta propia (mejora 45 (4)).
  inline?: boolean
  person: DayPerson
  single: boolean
  items: OtherItem[]
  // Las mismas cosas con lo escrito ya aplicado a las cantidades.
  applied: OtherItem[]
  // Lo que se está escribiendo en cada cantidad (por clave).
  texts: Record<string, string>
  // null con una cantidad mal escrita.
  kcal: number | null
  error: OtherError | null
  removed: Removed | null
  // Lo que ofrece el buscador: alimentos por grupo y, como extras, sobras y platos.
  choices: OtherChoices
  // Alimentos propios que aquí no se ofrecen: sus productos de Mercadona tampoco salen como nuevos.
  alsoLinked: readonly Food[]
  stock: DayView['stock']
  catalog: DayView['catalog']
  onAdd: (value: string) => void
  // Crear un alimento nuevo (a mano o desde Mercadona) sin salir de la comida.
  onCreateFood: (prefill: FoodPrefill) => void
  onRemove: (key: string) => void
  onUndo: () => void
  onText: (key: string, text: string) => void
}

const DOT_COLOR = { 1: 'bg-person-1', 2: 'bg-person-2' } as const
const COOKED_NOW = 'Cocinado ahora: revisa los gramos de la ración.'

// Las líneas de stock de una cosa: una sola, o las de un plato cocinado ahora.
function linesOf(item: OtherItem, catalog: DayView['catalog'], owner: string): ProposalLine[] {
  const own = { hint: null, diners: 1, owner, role: 'main' as const }
  if (item.kind === 'food') {
    const name = catalog.foods.get(item.foodId)?.name ?? 'Alimento'
    return [{ ...own, key: item.key, target: { foodId: item.foodId }, name, quantity: item.grams, unit: 'g' }]
  }
  if (item.kind === 'leftover') {
    const name = catalog.dishes.get(item.dishId)?.name ?? 'Plato'
    return [{ ...own, key: item.key, target: { dishId: item.dishId }, name, quantity: item.servings, unit: 'servings' }]
  }
  return item.lines.map((part) => ({
    ...own,
    key: part.key,
    target: { foodId: part.foodId },
    name: part.name,
    quantity: part.grams,
    unit: 'g',
  }))
}

// El nombre de una cosa: el del plato cocinado ahora o el de su única línea.
function itemName(item: OtherItem, catalog: DayView['catalog']): string {
  if (item.kind === 'dish') return catalog.dishes.get(item.dishId)?.name ?? 'Plato'
  return linesOf(item, catalog, '')[0].name
}

type RemoveProps = { name: string; onClick: () => void }

function RemoveButton({ name, onClick }: RemoveProps) {
  return (
    <Button type="button" variant="ghost" size="icon" aria-label={`Quitar ${name}`} onClick={onClick}>
      <X className="size-5" strokeWidth={1.9} aria-hidden />
    </Button>
  )
}

// Lo que una persona comió en casa en lugar de lo del plan: sobras, alimentos del stock o un plato cocinado ahora.
export function OtherMealCard(props: Props) {
  const { inline = false, person, single, items, applied, texts, kcal, error, removed, choices, alsoLinked, stock, catalog } = props
  const name = person.member.displayName
  const titleId = useId()
  const ref = useRef<HTMLDivElement>(null)
  const undoRef = useRef<HTMLButtonElement>(null)
  const invalid = invalidOtherKeys(applied)
  const isByEyeLine = (line: ProposalLine) => {
    const food = 'foodId' in line.target ? catalog.foods.get(line.target.foodId) : undefined
    return food !== undefined && isByEye(food)
  }
  const short = applied
    .flatMap((item) => linesOf(item, catalog, person.member.userId))
    .filter((line) => !invalid.has(line.key) && !isByEyeLine(line) && allocationText(line, stock).short > 0).length


  const addTrigger = () => ref.current?.querySelector<HTMLElement>(SEARCH_SELECT_TRIGGER)

  // Con un aviso, el foco va a lo que hay que arreglar: la cantidad mal escrita o el selector.
  useEffect(() => {
    if (!error) return
    const target =
      ref.current?.querySelector<HTMLElement>('input[aria-invalid="true"]') ??
      ref.current?.querySelector<HTMLElement>(SEARCH_SELECT_TRIGGER)
    target?.focus()
    target?.scrollIntoView?.({ block: 'center' })
  }, [error])

  useEffect(() => {
    if (removed) undoRef.current?.focus()
  }, [removed])

  const undo = () => {
    props.onUndo()
    addTrigger()?.focus()
  }

  // El «Quitar» va fuera de la fila (y en un plato el `pr-12` ya alinea): sin hueco de edición dentro, o el
  // nombre se queda sin sitio entre las dos reservas y el campo de cantidad.
  const row = (line: ProposalLine) => (
    <LineRow
      key={line.key}
      reserveEditSlot={false}
      line={line}
      food={'foodId' in line.target ? catalog.foods.get(line.target.foodId) : undefined}
      text={texts[line.key] ?? formatNumber(line.quantity)}
      onChange={(text) => props.onText(line.key, text)}
      stock={stock}
      invalid={invalid.has(line.key)}
      byEye={isByEyeLine(line)}
    />
  )

  return (
    <Card
      ref={ref}
      role="group"
      aria-labelledby={titleId}
      data-other-card={person.member.userId}
      className={inline ? 'gap-2.5 rounded-inner bg-secondary p-2.5 shadow-none dark:ring-0' : undefined}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <CardTitle id={titleId} className="flex min-w-0 items-start gap-2 break-words">
          {!single && <span aria-hidden className={cn('mt-[5px] size-2.5 shrink-0 rounded-full', DOT_COLOR[person.person])} />}
          {single ? '¿Qué comiste?' : `Qué comió ${name}`}
        </CardTitle>
        {items.length > 0 && kcal !== null && (
          <span className="text-body tabular-nums text-muted-foreground">{`≈ ${formatDecimal(kcal, 0)} kcal`}</span>
        )}
      </div>
      <ShortNotice count={short} />
      {items.length > 0 && (
        <ul className="flex flex-col gap-3">
          {items.map((item) => {
            const label = itemName(item, catalog)
            const remove = <RemoveButton name={label} onClick={() => props.onRemove(item.key)} />
            if (item.kind !== 'dish') {
              return (
                <li key={item.key} className="flex items-start gap-1">
                  <div className="min-w-0 flex-1">
                    <ul>{linesOf(item, catalog, person.member.userId).map(row)}</ul>
                    {item.kind === 'food' && item.recommendedG !== undefined && (
                      <p className="text-label font-normal text-muted-foreground">{`recomendado: ${formatNumber(item.recommendedG)} g`}</p>
                    )}
                  </div>
                  {remove}
                </li>
              )
            }
            return (
              <li key={item.key} className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-col">
                    <span className="text-body font-[650] break-words">{label}</span>
                    <span className="text-label font-normal text-muted-foreground">{COOKED_NOW}</span>
                  </div>
                  {remove}
                </div>
                {/* El hueco de la derecha alinea estas cantidades con las que llevan «Quitar» al lado. */}
                <ul className="flex flex-col gap-3 border-l-2 border-border pr-12 pl-3">{linesOf(item, catalog, person.member.userId).map(row)}</ul>
              </li>
            )
          })}
        </ul>
      )}
      {removed && (
        <div className="flex items-center justify-between gap-2 rounded-inner bg-secondary py-1 pr-1 pl-2.5">
          <p className="min-w-0 text-body break-words">{`Has quitado ${itemName(removed.item, catalog)}.`}</p>
          <Button ref={undoRef} type="button" variant="ghost" onClick={undo}>
            Deshacer
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error.message}
        </p>
      )}
      <FoodSearchSelect
        label={single ? 'Añadir plato, sobras o alimento' : `Añadir plato, sobras o alimento de ${name}`}
        searchLabel="Buscar"
        placeholder="Elige qué añadir"
        foods={choices.foods}
        groupBy={otherFoodGroup}
        extraOptions={choices.extraOptions}
        alsoLinked={alsoLinked}
        value=""
        onChange={(value) =>
          props.onAdd(value.startsWith('leftover:') || value.startsWith('dish:') ? value : `food:${value}`)
        }
        onCreate={props.onCreateFood}
        emptyText="No hay nada que añadir."
      />
    </Card>
  )
}
