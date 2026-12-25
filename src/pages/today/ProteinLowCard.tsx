import { GlassWater } from 'lucide-react'
import { useContext, useEffect } from 'react'
import { FitNowNoticeSkeleton } from '@/components/screenSkeletons'
import { Button } from '@/components/ui/button'
import { todayISO } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import { fitNow, shortfallOf } from '@/lib/fitNow'
import { SHORTFALL_SHOW_G } from '@/lib/dayWarnings'
import type { DayView } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import { shakeAdditionOf } from '@/lib/mealAdditionsView'
import type { MealConfirmation } from '@/lib/mealLogs'
import { proteinLow } from '@/lib/proteinForecast'
import { proteinSuggestions } from '@/lib/proteinSuggestions'
import { FitNowContext } from './fitNowContext'
import { FitNowProposals } from './FitNowProposals'
import { ProteinSuggestions } from './ProteinSuggestions'
import { doseText, type AdditionApi } from './useAdditions'
import type { DayPerson } from './useDayPortions'

type Props = {
  view: DayView
  person: DayPerson
  // La comida de esta tarjeta: el aviso solo sale donde se propone el batido.
  meal: MealType
  confirmations: MealConfirmation[]
  date: string
  now: Date
  additions: AdditionApi
}

// Aviso del mismo día (fase 36 C): la previsión de proteína queda por debajo del objetivo. Propone el batido (o subir el
// que ya llevaba el plan) y, si ni así llega, qué añadir de lo que hay en casa. Un solo botón principal: el aviso usa «outline».
export function ProteinLowCard({ view, person, meal: cardMeal, confirmations, date, now, additions }: Props) {
  const { userId, displayName } = person.member
  const fit = useContext(FitNowContext)
  const low = proteinLow(view, confirmations, date, now, userId)
  const shown = low !== null && low.meal === cardMeal
  // Lo que sobra en casa (issue 117), solo hoy y si no se pasa ya de kcal: entonces reemplaza a la lista de siempre.
  const shortfall = shown && fit && date === fit.today ? shortfallOf(view, person, confirmations, date) : null
  const wanted = shortfall !== null
  const request = fit?.request
  useEffect(() => {
    if (wanted) request?.()
  }, [wanted, request])
  if (!low || !shown) return null
  const { dose, meal } = low
  const stillMissing = low.missingAfterShakeG >= SHORTFALL_SHOW_G
  const suggestions = stillMissing ? proteinSuggestions(view, person, confirmations, date, low.missingAfterShakeG) : null
  const current = shakeAdditionOf(person)
  const surplusLoading = wanted && (fit?.state.status === 'idle' || fit?.state.status === 'loading')
  const proposals =
    shortfall && fit?.state.status === 'ready'
      ? fitNow({
          shortfall,
          surplus: fit.state.data.surplus,
          candidates: fit.state.data.candidates,
          foods: view.catalog.foods,
          shakeFoodId: person.profile?.shakeFoodId ?? null,
          today: fit.today,
        }).proposals.filter((proposal) => proposal.proteinG >= SHORTFALL_SHOW_G)
      : []
  const self = userId === fit?.userId
  const lead = self ? (dose ? 'O come ahora' : 'Come ahora') : dose ? 'O puede comer ahora' : 'Puede comer ahora'

  return (
    <div role="status" className="flex flex-col gap-2.5 rounded-card bg-warning-soft p-3 text-body text-warning-foreground">
      <p className="flex items-start gap-2">
        <GlassWater className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
        <span>
          <strong>
            {displayName}, {date === todayISO(now) ? 'hoy' : 'ese día'} vas a quedarte en ~{formatDecimal(low.forecastG, 0)} g de proteína
          </strong>{' '}
          (objetivo {formatDecimal(low.targetG, 0)}).
        </span>
      </p>
      {dose && (
        <Button
          type="button"
          variant="outline"
          disabled={additions.busy}
          className="h-auto min-h-11 justify-start py-2 text-left whitespace-normal text-foreground"
          onClick={() => {
            const who = { name: displayName, meal }
            const input = { date, meal, userId, foodId: dose.foodId, grams: dose.grams, kind: 'shake' as const, proposed: true }
            if (low.upgrade) additions.raiseShake(who, input, current, doseText(dose.grams))
            else additions.add(who, input, 'Batido')
          }}
        >
          <GlassWater strokeWidth={1.9} aria-hidden />
          {low.upgrade ? 'Subir el batido' : 'Añadir batido'} · {doseText(dose.grams)}
        </Button>
      )}
      {surplusLoading && <FitNowNoticeSkeleton />}
      {fit && proposals.length > 0 && (
        <div className="flex flex-col gap-2">
          <p>{lead} algo que sobra en casa:</p>
          <FitNowProposals proposals={proposals} disabled={fit.busy} onAccept={(proposal) => void fit.accept(person, proposal)} />
          {fit.error && (
            <p role="alert" className="text-body text-destructive">
              {fit.error}
            </p>
          )}
        </div>
      )}
      {!surplusLoading && proposals.length === 0 && stillMissing && suggestions && suggestions.kind !== 'no_meal' && (
        <div className="flex flex-col gap-2">
          <p>{dose ? 'Aun así faltan' : 'Faltan'} ~{formatDecimal(low.missingAfterShakeG, 0)} g:</p>
          <ProteinSuggestions result={suggestions} person={person} date={date} additions={additions} />
        </div>
      )}
      {additions.error && (
        <p role="alert" className="text-body text-destructive">
          {additions.error}
        </p>
      )}
    </div>
  )
}
