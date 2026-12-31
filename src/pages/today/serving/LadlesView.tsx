import { Field } from '@/components/Field'
import { PersonDot } from '@/components/PersonDot'
import { potGrams, type PotShare } from '@/lib/cookingCard'
import { formatDecimal, parseDecimal } from '@/lib/decimal'
import { scoops } from '@/lib/servingShares'
import type { DayPerson } from '../useDayPortions'
import { LadleDrawing } from './LadleDrawing'

type LadlesViewProps = {
  share: PotShare
  people: DayPerson[]
  apart: boolean
  weight: string
  onWeight: (weight: string) => void
}

// Cucharones por persona y, si se pesa la olla, los gramos de cada una.
export function LadlesView({ share, people, apart, weight, onWeight }: LadlesViewProps) {
  const total = parseDecimal(weight)
  const grams = total !== null && total > 0 ? potGrams(total, share) : null
  const counts = scoops(share.map((item) => item.pct))
  const personOf = (userId: string) => people.find((item) => item.member.userId === userId)!

  return (
    <div className="flex flex-col gap-3">
      <p className="text-label font-normal text-muted-foreground">
        Remueve bien y sirve por rondas.{apart ? ' El reparto es sin contar lo que va aparte.' : ''}
      </p>
      <ul className="flex flex-col gap-4">
        {share.map((item, index) => {
          const { member, person } = personOf(item.userId)
          return (
            <li key={item.userId} className="flex flex-col gap-1">
              <p className="flex items-baseline justify-between gap-3">
                <span className="flex min-w-0 flex-wrap items-center gap-x-2">
                  <PersonDot name={member.displayName} person={person} />
                  <span className="text-label font-normal tabular-nums whitespace-nowrap text-muted-foreground">{item.pct} %</span>
                </span>
                <span className="shrink-0 text-body font-[650]">
                  <span className="text-quantity">{counts[index]}</span> {counts[index] === 1 ? 'cucharón' : 'cucharones'}
                </span>
              </p>
              <div className="grid grid-cols-4 gap-1">
                {Array.from({ length: counts[index] }, (_, ladle) => (
                  <LadleDrawing key={ladle} person={person} seed={30 + ladle} />
                ))}
              </div>
            </li>
          )
        })}
      </ul>
      <p className="border-t pt-3 text-body font-[650]">Repite hasta terminar de servir.</p>
      <div className="flex flex-col gap-2 border-t pt-3">
        <Field
          label="Peso de la comida cocinada, sin la olla (g)"
          hint="Opcional: si la pesas, te digo los gramos."
          placeholder="Ej. 1850"
          inputMode="decimal"
          autoComplete="off"
          className="tabular-nums"
          value={weight}
          onChange={(event) => onWeight(event.target.value)}
        />
        {grams && (
          <ul aria-label="Gramos para cada uno" className="flex flex-col gap-2">
            {grams.map((item) => {
              const { member, person } = personOf(item.userId)
              return (
                <li key={item.userId} className="flex min-h-11 items-center justify-between gap-2">
                  <PersonDot name={member.displayName} person={person} />
                  <span className="shrink-0 text-quantity">
                    {formatDecimal(item.grams, 0)}
                    <small className="text-label font-normal text-muted-foreground"> g</small>
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
