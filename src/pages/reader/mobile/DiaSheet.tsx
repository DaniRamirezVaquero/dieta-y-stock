import { ChevronLeft, ChevronRight } from 'lucide-react'
import { kcalGap, lowProtein, missingText, STATE_LABEL, type MarkState } from '@/lib/readerView'
import { MEAL_LABEL } from '@/lib/dietLabels'
import type { Macros } from '@/lib/nutrition'
import type { ReaderDay, ReaderMeal, ReaderReport } from '@/lib/readerReport'
import { fullDay, int, shortWeekday } from './format'
import { Sheet } from './Sheet'
import { OUTLINE_BUTTON } from './styles'
import { MarkChip, Note } from './ui'

const MACROS: ReadonlyArray<{ key: 'protein' | 'carbs' | 'fat'; label: string }> = [
  { key: 'protein', label: 'Proteína' },
  { key: 'carbs', label: 'Hidratos' },
  { key: 'fat', label: 'Grasa' },
]
// La barra llega hasta 1,6 veces el objetivo; la raya es el objetivo.
const SCALE = 1.6

function gapText(day: ReaderDay): string {
  if (!day.complete) {
    const missing = missingText(day)
    return missing ? `Día incompleto: ${missing.toLowerCase()}` : 'Sin plan ese día'
  }
  const gap = kcalGap(day)
  if (gap === null) return 'Sin objetivo con el que comparar'
  return gap === 0 ? 'Justo en su objetivo' : `${int(Math.abs(gap))} kcal por ${gap > 0 ? 'encima' : 'debajo'} de su objetivo`
}

const figures = (macros: Macros | null, approx: boolean) => (macros && macros.kcal > 0 ? `${approx ? '≈ ' : ''}${int(macros.kcal)} kcal · ${int(macros.protein)} g prot.` : '')

const dish = (meal: ReaderMeal): string => {
  if (meal.state === 'unrecorded') return 'No se sabe qué comió'
  if (meal.state === 'skipped') return 'No comió nada'
  if (meal.state === 'none') return meal.eaten ?? 'Sin plan'
  return meal.eaten ?? meal.planned ?? (meal.state === 'free' ? 'Comida libre' : 'No se sabe qué comió')
}

function Row({ state, title, kcal, plate, planned }: { state: MarkState; title: string; kcal: string; plate: string; planned?: string | null }) {
  return (
    <li className="grid grid-cols-[26px_minmax(0,1fr)] items-start gap-x-2.5 border-t border-border py-[7px]">
      <MarkChip state={state} />
      <div className="min-w-0">
        <div className="flex justify-between gap-2 text-[12.5px] leading-[1.3] text-muted-foreground">
          <span>
            {title} · {STATE_LABEL[state]}
          </span>
          <span className="whitespace-nowrap tabular-nums">{kcal}</span>
        </div>
        <div className="text-sm leading-[1.3] font-semibold [overflow-wrap:anywhere]">{plate}</div>
        {planned && <div className="text-[12.5px] leading-[1.3] text-muted-foreground [overflow-wrap:anywhere]">Tocaba: {planned}</div>}
      </div>
    </li>
  )
}

export function DiaSheet({ report, day, onDay }: { report: ReaderReport; day: string; onDay: (day: string | null) => void }) {
  const index = report.days.findIndex((item) => item.date === day)
  const current = report.days[index]
  if (!current) return null
  const { eaten, target } = current
  const previous = report.days[index - 1]
  const next = report.days[index + 1]
  return (
    <Sheet title={fullDay(current.date)} onClose={() => onDay(null)}>
      <div className="flex flex-col gap-2">
        <div>
          <p className="flex items-baseline gap-1.5">
            <span className="text-[26px] leading-[1.1] font-[750] tracking-[-0.02em] tabular-nums">{eaten ? int(eaten.kcal) : '–'}</span>
            <span className="text-[13px] text-muted-foreground">kcal</span>
          </p>
          <Note>{gapText(current)}</Note>
        </div>
        {eaten && (
          <ul aria-label="Macros">
            {MACROS.map(({ key, label }) => (
              <li key={key} className="grid min-h-6 grid-cols-[66px_minmax(0,1fr)_84px] items-center gap-x-2">
                <span className="text-[13px] font-[650]">{label}</span>
                <span aria-hidden className="relative block h-2 rounded-full bg-secondary">
                  {target && target[key] > 0 && (
                    <>
                      <span className="block h-2 rounded-full bg-primary" style={{ width: `${Math.min(100, (eaten[key] / target[key] / SCALE) * 100)}%` }} />
                      <span className="absolute -top-[3px] h-3.5 border-l-2 border-foreground" style={{ left: `${100 / SCALE}%` }} />
                    </>
                  )}
                </span>
                <span className="text-right text-[13px] whitespace-nowrap tabular-nums">
                  <b>{int(eaten[key])}</b>
                  <span className="text-muted-foreground">{target ? ` / ${int(target[key])} g` : ' g'}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {lowProtein(current) && target && <span className="self-start rounded-full bg-warning-soft px-[9px] py-[3px] text-[12.5px] font-[650] text-warning-foreground tabular-nums">Proteína bajo su mínimo, {int(target.proteinMin)} g</span>}
        <ul>
          {current.meals.map((meal) => (
            <Row
              key={meal.meal}
              state={meal.state}
              title={MEAL_LABEL[meal.meal]}
              kcal={figures(meal.macros, meal.approx)}
              plate={dish(meal)}
              planned={meal.state === 'skipped' || meal.state === 'unrecorded' || (meal.eaten && meal.eaten !== meal.planned) ? meal.planned : null}
            />
          ))}
          {current.extras.map((extra, position) => (
            <Row key={`extra-${position}`} state="extra" title={`A las ${extra.time}`} kcal={figures(extra.macros, extra.approx)} plate={extra.name} />
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-2">
          <div>
            {previous && (
              <button type="button" className={OUTLINE_BUTTON} onClick={() => onDay(previous.date)} aria-label={`Día anterior, ${fullDay(previous.date)}`}>
                <ChevronLeft className="size-[18px]" aria-hidden />
                {shortWeekday(previous.date)}
              </button>
            )}
          </div>
          <div>
            {next && (
              <button type="button" className={OUTLINE_BUTTON} onClick={() => onDay(next.date)} aria-label={`Día siguiente, ${fullDay(next.date)}`}>
                {shortWeekday(next.date)}
                <ChevronRight className="size-[18px]" aria-hidden />
              </button>
            )}
          </div>
        </div>
      </div>
    </Sheet>
  )
}
