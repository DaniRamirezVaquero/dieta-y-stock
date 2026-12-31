import { ChevronRight, Package, Search, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { FoodUseRow } from '@/components/FoodUseRow'
import { PlanSearchSkeleton } from '@/components/screenSkeletons'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { addDays, formatDayLong, mondayOf } from '@/lib/dates'
import { MEAL_LABEL, WEEKDAY_SHORT, type Weekday } from '@/lib/dietLabels'
import { foodUses, usesSummary, type FoodUseRow as Row } from '@/lib/foodUses'
import { formatDecimal } from '@/lib/decimal'
import { gramsOf, mealCount, pendingFoods, searchWeek, type SearchFood } from '@/lib/planSearch'
import { computeNeeds } from '@/lib/shoppingNeeds'
import { preparedByDish } from '@/lib/stockView'
import { cn } from '@/lib/utils'
import { stockFoodPath } from '@/routes/paths'
import { PlanLoadError } from './PlanLoadError'
import { usePlanSearch, type PlanSearchState } from './usePlanSearch'
import { WeekNav } from './WeekNav'

const gramsText = (grams: number) => `${formatDecimal(Math.round(grams), 0)} g`

type Entry = { row: Row; food: string; past: boolean }

// Los siete días con lo que sale en cada uno: tocar uno baja hasta él.
function SearchStrip({ monday, entries, many, today }: { monday: string; entries: Entry[]; many: boolean; today: string }) {
  return (
    <div role="group" aria-label="Día de la semana" className="flex gap-0.5 rounded-control bg-secondary p-0.5 dark:bg-card">
      {Array.from({ length: 7 }, (_, index) => {
        const date = addDays(monday, index)
        const rows = entries.filter((entry) => entry.row.date === date).map((entry) => entry.row)
        const grams = gramsOf(rows)
        const value = rows.length === 0 ? '' : many ? `${mealCount(rows)} com.` : grams > 0 ? gramsText(grams) : '·'
        return (
          <button
            key={date}
            type="button"
            disabled={rows.length === 0}
            aria-label={`${formatDayLong(date)}${value ? `: ${value === '·' ? 'a gusto' : value}` : ''}`}
            onClick={() => document.getElementById(`buscado-${date}`)?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })}
            className={cn(
              'flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center rounded-inner text-muted-foreground',
              rows.length > 0 && 'bg-card text-foreground shadow-elegido dark:bg-secondary',
            )}
          >
            <span aria-hidden className="text-label">{WEEKDAY_SHORT[(index + 1) as Weekday]}</span>
            <span aria-hidden className={cn('text-body tabular-nums', rows.length > 0 ? 'font-bold' : 'font-[650]')}>
              {Number(date.slice(8))}
            </span>
            <span aria-hidden className={cn('min-h-4 text-[11px] font-bold tabular-nums', date < today ? 'text-muted-foreground' : 'text-primary')}>
              {value}
            </span>
          </button>
        )
      })}
    </div>
  )
}

function DayCard({ date, entries, today, many }: { date: string; entries: Entry[]; today: string; many: boolean }) {
  const past = date < today
  return (
    <section id={`buscado-${date}`} aria-label={formatDayLong(date)} className="scroll-mt-4">
      <div className="flex items-baseline gap-2 px-1 pb-1.5">
        <h2 className="text-section">{formatDayLong(date)}</h2>
        {past ? (
          <span className="text-label text-muted-foreground">ya pasó, no cuenta</span>
        ) : (
          date === today && <span className="text-label text-muted-foreground">hoy</span>
        )}
      </div>
      <ul className={cn('overflow-hidden rounded-card bg-card shadow-recipiente dark:ring-1 dark:ring-border', past && 'text-muted-foreground')}>
        {entries.map(({ row, food }) => (
          <FoodUseRow
            key={`${food}|${row.key}`}
            row={row}
            today={today}
            when={row.meal === null ? 'Puntual' : MEAL_LABEL[row.meal]}
            label={many ? food : undefined}
          />
        ))}
      </ul>
    </section>
  )
}

// «Hay 240 g en casa: sobran 90 g», como en la ficha de Stock (solo en la semana en curso).
function StockLink({ entry, state, today }: { entry: SearchFood; state: Extract<PlanSearchState, { status: 'ready' }>; today: string }) {
  const { statics, stock } = state
  const days = [...statics.views, ...(statics.after ?? [])]
  const { lines } = computeNeeds({ days, batches: statics.data.plan.batches, prepared: preparedByDish(stock), today })
  const foods = new Map(statics.data.foods.map((food) => [food.id, food]))
  const uses = foodUses({ foodId: entry.food.id, lines, days, stock, foods, today })
  if (uses.stock <= 0) return null
  const balance = usesSummary(uses, entry.food)?.balance
  return (
    <Link to={stockFoodPath(entry.food.id)} className="flex min-h-11 items-center gap-2.5 rounded-control bg-secondary px-3.5 py-1.5 tabular-nums dark:bg-card">
      <Package className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
      <span className="min-w-0 flex-1">
        Hay {gramsText(uses.stock)} en casa
        {balance && (
          <>
            : <b className="font-[650]">{balance.text.charAt(0).toLowerCase() + balance.text.slice(1)}</b>
          </>
        )}
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
    </Link>
  )
}

type Props = {
  householdId: string
  monday: string
  today: string
  query: string
  onQuery: (query: string) => void
  onWeek: (monday: string) => void
  onClose: () => void
}

export function PlanSearch({ householdId, monday, today, query, onQuery, onWeek, onClose }: Props) {
  const { state, retry } = usePlanSearch(householdId, monday, today)
  const input = useRef<HTMLInputElement>(null)
  const [picked, setPicked] = useState<string | null>(null)
  // El campo sale enfocado al abrir; al volver de una comida, ya con algo escrito, no saca el teclado.
  useEffect(() => {
    if (query === '') input.current?.focus()
    // Solo al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const thisMonday = mondayOf(today)
  const write = (value: string) => {
    setPicked(null)
    onQuery(value)
  }

  const header = (
    <>
      <div className="flex items-center gap-2 pb-2">
        <div className="relative min-w-0 flex-1">
          <Search aria-hidden strokeWidth={1.9} className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={input}
            type="search"
            aria-label="Buscar un alimento en el plan"
            placeholder="¿Qué alimento buscas?"
            autoComplete="off"
            enterKeyHint="search"
            value={query}
            onChange={(event) => write(event.target.value)}
            className="pr-11 pl-10 [&::-webkit-search-cancel-button]:hidden"
          />
          {query !== '' && (
            <button
              type="button"
              aria-label="Borrar lo escrito"
              onClick={() => {
                write('')
                input.current?.focus()
              }}
              className="absolute inset-y-0 right-0 flex size-11 items-center justify-center rounded-control text-muted-foreground"
            >
              <X className="size-5" strokeWidth={1.9} aria-hidden />
            </button>
          )}
        </div>
        <Button type="button" variant="ghost" className="text-primary" onClick={onClose}>
          Cerrar
        </Button>
      </div>
      <WeekNav monday={monday} thisMonday={thisMonday} onWeek={onWeek} onThisWeek={() => onWeek(thisMonday)} />
    </>
  )

  let body: ReactNode
  if (state.status === 'loading') body = <PlanSearchSkeleton />
  else if (state.status === 'error') body = <PlanLoadError message="No se ha podido mirar el plan." onRetry={retry} />
  else if (query.trim() === '') {
    const pending = pendingFoods(state.foods)
    body = (
      <div className="flex flex-col gap-2">
        <h2 className="px-1 text-section">
          {monday === thisMonday ? 'Lo que queda por comer esta semana' : monday > thisMonday ? 'Lo que se come esa semana' : 'Esa semana ya pasó'}
        </h2>
        {pending.length > 0 && (
          <ul className="overflow-hidden rounded-card bg-card shadow-recipiente dark:ring-1 dark:ring-border">
            {pending.map((entry) => (
              <li key={entry.food.id} className="border-t border-border first:border-t-0">
                <button type="button" onClick={() => write(entry.food.name)} className="flex min-h-13 w-full items-center gap-3 px-3.5 py-1.5 text-left">
                  <span className="min-w-0 flex-1 font-[650] break-words">{entry.food.name}</span>
                  <span className="shrink-0 text-label text-muted-foreground tabular-nums">
                    {mealCount(entry.rows)} {mealCount(entry.rows) === 1 ? 'comida' : 'comidas'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    )
  } else {
    const matches = searchWeek(state.foods, query)
    if (matches.length === 0) {
      body = (
        <Card>
          <p className="flex flex-col gap-1">
            <span className="text-section break-words">
              No hay «{query.trim()}» {monday === thisMonday ? 'esta' : 'esa'} semana
            </span>
            <span className="text-muted-foreground">Ninguna comida del plan lleva ese alimento.</span>
          </p>
          <Button type="button" variant="outline" onClick={() => onWeek(addDays(monday, 7))}>
            Mirar la semana siguiente
          </Button>
        </Card>
      )
    } else {
      const chosen = matches.find((entry) => entry.food.id === picked) ?? (matches.length === 1 ? matches[0] : null)
      const shown = chosen ? [chosen] : matches
      const many = shown.length > 1
      const entries: Entry[] = shown.flatMap(({ food, rows, past }) => [
        ...rows.map((row) => ({ row, food: food.name, past: false })),
        ...past.map((row) => ({ row, food: food.name, past: true })),
      ])
      // Lo pendiente por orden y lo pasado al final.
      const dates = [...new Set(entries.map((entry) => entry.row.date))].sort(
        (a, b) => Number(a < today) - Number(b < today) || a.localeCompare(b),
      )
      const pendingRows = shown.flatMap((entry) => entry.rows)
      const meals = mealCount(pendingRows)
      const grams = gramsOf(pendingRows)
      const summary = many
        ? `${meals === 1 ? 'Queda' : 'Quedan'} ${meals} ${meals === 1 ? 'comida' : 'comidas'}`
        : meals === 0
          ? 'No queda ninguna comida con él'
          : grams > 0
            ? `${grams === 1 ? 'Queda' : 'Quedan'} ${gramsText(grams)} en ${meals} ${meals === 1 ? 'comida' : 'comidas'}`
            : `En ${meals} ${meals === 1 ? 'comida' : 'comidas'}, a gusto`
      body = (
        <div className="flex flex-col gap-3">
          {matches.length > 1 && (
            <div className="-mr-4 flex gap-2 overflow-x-auto pr-4" role="group" aria-label="Alimento">
              {[{ id: null, name: 'Todos' }, ...matches.map((entry) => ({ id: entry.food.id, name: entry.food.name }))].map((chip) => (
                <button
                  key={chip.id ?? 'todos'}
                  type="button"
                  aria-pressed={(chosen?.food.id ?? null) === chip.id}
                  onClick={() => setPicked(chip.id)}
                  className={cn(
                    'min-h-11 shrink-0 rounded-full px-3.5 font-[650] whitespace-nowrap',
                    (chosen?.food.id ?? null) === chip.id ? 'bg-primary text-primary-foreground' : 'border border-border bg-card',
                  )}
                >
                  {chip.name}
                </button>
              ))}
            </div>
          )}
          <SearchStrip monday={monday} entries={entries} many={many} today={today} />
          <p role="status" className="flex flex-col px-1">
            <span className="text-title break-words">{many ? `${shown.length} alimentos con «${query.trim()}»` : shown[0].food.name}</span>
            <span className="text-muted-foreground tabular-nums">{summary}</span>
          </p>
          {!many && monday === thisMonday && <StockLink entry={shown[0]} state={state} today={today} />}
          {dates.map((date) => (
            <DayCard key={date} date={date} entries={entries.filter((entry) => entry.row.date === date)} today={today} many={many} />
          ))}
        </div>
      )
    }
  }

  return (
    <>
      {header}
      {body}
    </>
  )
}
