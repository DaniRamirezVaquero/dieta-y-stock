import { MEAL_LABEL } from '@/lib/dietLabels'
import type { ReaderDay, ReaderExtra, ReaderMeal } from '@/lib/readerReport'
import { lowProtein, STATE_LABEL, type MarkState } from '@/lib/readerView'
import { cn } from '@/lib/utils'
import { difference, lower, whole } from './format'
import { Chip, Muted } from './ui'

type Entry = { key: string; title: string; state: MarkState; dish: string; planned: string | null; kcal: string }

function figures(item: ReaderMeal | ReaderExtra): string {
  const { macros, approx } = item
  if (!macros || (macros.kcal === 0 && macros.protein === 0)) return ''
  return `${approx ? '≈ ' : ''}${whole(macros.kcal)} kcal · ${whole(macros.protein)} g prot.`
}

function dishOf(meal: ReaderMeal): string {
  switch (meal.state) {
    case 'plan':
      return meal.planned ?? meal.eaten ?? STATE_LABEL.plan
    case 'skipped':
      return 'No comió nada'
    case 'free':
      return meal.eaten ?? `${MEAL_LABEL[meal.meal]} libre`
    case 'none':
      return 'Sin plan ese día'
    default:
      return meal.eaten ?? 'No se sabe qué comió'
  }
}

function entries(day: ReaderDay): Entry[] {
  return [
    ...day.meals.map((meal): Entry => ({
      key: meal.meal,
      title: MEAL_LABEL[meal.meal],
      state: meal.state,
      dish: dishOf(meal),
      planned: meal.planned && meal.state !== 'plan' && meal.state !== 'free' ? `Tocaba: ${lower(meal.planned)}` : null,
      kcal: figures(meal),
    })),
    ...day.extras.map((extra, index): Entry => ({ key: `extra-${index}`, title: `Extra, ${extra.time}`, state: 'extra', dish: extra.name, planned: null, kcal: figures(extra) })),
  ]
}

// kcal y macros del día; la marca de la barra es el objetivo (la barra llega al 160 %).
function Totals({ day }: { day: ReaderDay }) {
  const macros = [
    { label: 'Proteína', key: 'protein' as const },
    { label: 'Hidratos', key: 'carbs' as const },
    { label: 'Grasa', key: 'fat' as const },
  ]
  const text = difference(day)
  return (
    <div className="flex flex-col gap-2">
      <div>
        <p className="flex items-baseline gap-1.5">
          <span className="text-[26px] leading-[1.1] font-[750] tracking-[-0.02em] tabular-nums">{whole(day.eaten?.kcal)}</span>
          <span className="text-[13px] text-muted-foreground">kcal</span>
        </p>
        {text && <Muted className="mt-0.5">{text}</Muted>}
      </div>
      {day.eaten && (
        <ul>
          {macros.map(({ label, key }) => {
            const value = day.eaten?.[key] ?? 0
            const goal = day.complete ? (day.target?.[key] ?? null) : null
            return (
              <li key={key} className="grid h-6 grid-cols-[62px_minmax(0,1fr)_auto] items-center gap-x-2">
                <span className="text-[13px] font-[650]">{label}</span>
                <span aria-hidden className="relative block h-2 rounded-full bg-secondary">
                  {goal ? (
                    <>
                      <span style={{ width: `${Math.min(100, (value / goal / 1.6) * 100)}%` }} className="block h-2 rounded-full bg-primary" />
                      <span className="absolute -top-[3px] left-[62.5%] h-3.5 border-l-2 border-foreground" />
                    </>
                  ) : null}
                </span>
                <span className="text-right text-[13px] whitespace-nowrap tabular-nums">
                  <b>{whole(value)}</b>
                  <span className="text-muted-foreground">{goal ? ` / ${whole(goal)} g` : ' g'}</span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {lowProtein(day) && (
        <span className="self-start rounded-full bg-warning-soft px-2.5 py-0.5 text-[12.5px] font-[650] text-warning-foreground tabular-nums">Proteína bajo su mínimo, {whole(day.target?.proteinMin)} g</span>
      )}
    </div>
  )
}

const Dish = ({ text }: { text: string }) => (
  <p className="line-clamp-3 text-sm leading-[1.3] font-semibold text-pretty [overflow-wrap:anywhere]" title={text}>
    {text}
  </p>
)

// `columns`: totales a la izquierda y las comidas en columnas (tablet horizontal). `meals`: solo las columnas (vertical,
// donde las cifras del día van junto al título). `stack`: todo en una columna (escritorio).
export function DayDetail({ day, variant }: { day: ReaderDay; variant: 'columns' | 'meals' | 'stack' }) {
  const list = entries(day)
  if (variant === 'stack') {
    return (
      <div className="flex flex-col gap-2.5">
        <Totals day={day} />
        <ul>
          {list.map((item) => (
            <li key={item.key} className="grid grid-cols-[26px_minmax(0,1fr)] items-start gap-x-2.5 border-t py-2">
              <Chip state={item.state} />
              <div className="min-w-0">
                <p className="flex flex-wrap justify-between gap-x-2 text-[12.5px] leading-[1.3] text-muted-foreground tabular-nums">
                  <span>
                    {item.title} · {STATE_LABEL[item.state]}
                  </span>
                  <span className="whitespace-nowrap">{item.kcal}</span>
                </p>
                <Dish text={item.dish} />
                {item.planned && <p className="line-clamp-2 text-[12.5px] leading-[1.3] text-muted-foreground" title={item.planned}>{item.planned}</p>}
              </div>
            </li>
          ))}
        </ul>
      </div>
    )
  }
  return (
    <div className={cn('grid gap-x-4', variant === 'columns' ? 'grid-cols-[212px_minmax(0,1fr)]' : '-ml-2 grid-cols-1')}>
      {variant === 'columns' && <Totals day={day} />}
      <ul className={cn('grid min-w-0', list.length > 5 ? 'grid-cols-[repeat(auto-fit,minmax(112px,1fr))] gap-y-3' : 'auto-cols-fr grid-flow-col')}>
        {list.map((item) => (
          <li key={item.key} className="flex min-w-0 flex-col gap-1 border-l px-2">
            <div className="flex items-center gap-1.5">
              <Chip state={item.state} />
              <div className="min-w-0">
                <p className="truncate text-[13px] leading-tight font-[650]">{item.title}</p>
                <p className="truncate text-xs leading-tight text-muted-foreground">{STATE_LABEL[item.state]}</p>
              </div>
            </div>
            <Dish text={item.dish} />
            {item.planned && <p className="line-clamp-3 text-[12.5px] leading-[1.3] text-muted-foreground" title={item.planned}>{item.planned}</p>}
            {item.kcal && <Muted>{item.kcal}</Muted>}
          </li>
        ))}
      </ul>
    </div>
  )
}
