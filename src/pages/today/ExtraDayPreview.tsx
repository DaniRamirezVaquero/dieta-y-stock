import { Fragment } from 'react'
import { TriangleAlert } from 'lucide-react'
import { PersonDot } from '@/components/PersonDot'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { formatDecimal, parseDecimal } from '@/lib/decimal'
import { isByEye } from '@/lib/foods'
import { allocationText } from '@/lib/mealAllocation'
import type { ProposalLine } from '@/lib/mealConsumption'
import { targetFit } from '@/lib/targetTolerance'
import { EatenBar } from './EatenBar'
import type { DayPreviewRow, ExtraForm, ReadyDay } from './useExtraMealForm'

const LETTERS = [
  ['P', 'proteína', 'protein'],
  ['H', 'hidratos', 'carbs'],
  ['G', 'grasa', 'fat'],
] as const

// «Cómo queda tu día»: lo comido y el plan del día con esta comida sumada, frente al objetivo.
export function ExtraDayPreview({ rows, userId }: { rows: DayPreviewRow[]; userId: string | null }) {
  if (rows.length === 0) return null
  const single = rows.length === 1
  const mine = single && rows[0].person.member.userId === userId
  return (
    <section aria-label={mine ? 'Cómo queda tu día' : 'Cómo queda el día'} className="flex flex-col gap-3 rounded-inner bg-secondary p-3">
      <h2 className="text-body font-[650]">{mine ? 'Cómo queda tu día' : 'Cómo queda el día'}</h2>
      {rows.map(({ person, eaten, planned, target }) => {
        const over = targetFit(planned.kcal, target.kcal) === 'above' ? Math.round(planned.kcal - target.kcal) : 0
        const name = person.member.displayName
        return (
          <div key={person.member.userId} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              {single ? <span className="sr-only">{name}</span> : <PersonDot name={name} person={person.person} />}
              <span className="ml-auto tabular-nums">
                <b className="text-body font-[650]">{formatDecimal(planned.kcal, 0)}</b>{' '}
                <span className="text-label font-normal text-muted-foreground">/ {formatDecimal(target.kcal, 0)} kcal</span>
              </span>
            </div>
            <EatenBar person={person.person} eaten={eaten.kcal} planned={planned.kcal} target={target.kcal} />
            <p className="flex flex-wrap gap-x-3 text-label font-normal tabular-nums text-muted-foreground">
              {LETTERS.map(([letter, title, macro]) => (
                <span key={letter} className="whitespace-nowrap">
                  <abbr title={title} className="font-bold text-foreground no-underline">
                    {letter}
                  </abbr>{' '}
                  {formatDecimal(planned[macro], 0)}/{formatDecimal(target[macro], 0)}
                </span>
              ))}
            </p>
            {over > 0 && (
              <p className="text-label font-normal text-muted-foreground">
                {single && mine
                  ? `Te pasas ${formatDecimal(over, 0)} kcal del objetivo si comes todo lo del plan.`
                  : `${name} se pasa ${formatDecimal(over, 0)} kcal del objetivo si come todo lo del plan.`}
              </p>
            )}
          </div>
        )
      })}
    </section>
  )
}

const stockLine = (foodId: string, name: string, grams: number): ProposalLine => ({
  key: foodId,
  target: { foodId },
  name,
  quantity: grams,
  unit: 'g',
  hint: null,
  diners: 1,
  owner: null,
  role: 'main',
})

// «Sale del stock»: lo de las personas que van con alimentos de casa, de dónde saldría y lo que falta. Solo con la fecha
// de hoy o pasada: una comida futura no gasta nada hasta que llegue.
export function ExtraStockCard({ form, day }: { form: ExtraForm; day: ReadyDay }) {
  const { state } = form
  if (state.date > form.today) return null
  const foodsPeople = state.selected.filter((id) => form.effectiveMode(state.people[id]) === 'foods')
  if (foodsPeople.length === 0) return null

  // Lo mismo de dos personas se suma: sale de un único stock.
  const grams = new Map<string, number>()
  for (const id of foodsPeople) {
    for (const item of state.people[id].items) {
      const value = parseDecimal(item.grams)
      if (value !== null && value > 0) grams.set(item.foodId, (grams.get(item.foodId) ?? 0) + value)
    }
  }
  const lines = [...grams].flatMap(([foodId, total]) => {
    const food = form.foods.get(foodId)
    if (!food || isByEye(food)) return []
    return [{ name: food.name, grams: total, ...allocationText(stockLine(foodId, food.name, total), day.stock) }]
  })
  if (lines.length === 0) return null

  const missing = lines.filter((line) => line.short > 0)
  const there = lines.filter((line) => line.short === 0)
  const names = (ids: string[]) => ids.map((id) => day.people.find((person) => person.member.userId === id)?.member.displayName ?? '').join(' y ')
  const partial = foodsPeople.length < state.selected.length

  return (
    <Card className="gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className="text-section">Sale del stock</h3>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {partial && <span className="text-label font-normal text-muted-foreground">Solo lo de {names(foodsPeople)}</span>}
          {missing.length > 0 && (
            <Badge variant="warning" className="h-auto whitespace-nowrap py-0.5">
              <TriangleAlert strokeWidth={1.9} aria-hidden />
              Falta {missing.length}
            </Badge>
          )}
        </span>
      </div>
      {there.length > 0 && (
        <p className="text-label font-normal break-words text-muted-foreground">
          {there.map((line, index) => (
            <Fragment key={line.name}>
              {index > 0 && ' · '}
              {line.name} {formatDecimal(line.grams, 0)} g {line.text}
            </Fragment>
          ))}
        </p>
      )}
      {missing.length > 0 && (
        <p className="text-label font-normal break-words text-muted-foreground">Falta en casa: {missing.map((line) => line.name).join(', ')}.</p>
      )}
    </Card>
  )
}
