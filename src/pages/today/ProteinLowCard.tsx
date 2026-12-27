import { Beef, ChevronDown, GlassWater } from 'lucide-react'
import { useContext, useEffect, useId, useState } from 'react'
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
import { belowProteinTarget } from '@/lib/targetTolerance'
import { cn } from '@/lib/utils'
import { FitNowContext } from './fitNowContext'
import { FitNowProposals } from './FitNowProposals'
import { MEAL_NOTICE_CLASS } from './mealNoticeClass'
import { leftText } from './proteinLeftText'
import { proteinLowTitle } from './proteinLowTitle'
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
// Es una fila de la tarjeta de comida, sin caja propia.
export function ProteinLowCard({ view, person, meal: cardMeal, confirmations, date, now, additions }: Props) {
  const { userId, displayName } = person.member
  const fit = useContext(FitNowContext)
  // Plegado al salir: ocupa una fila y quien quiera ignorarlo no tiene que pasar por las opciones.
  const [open, setOpen] = useState(false)
  const panelId = useId()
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
          excluded: person.exclusions?.own,
          today: fit.today,
        }).proposals.filter((proposal) => proposal.proteinG >= SHORTFALL_SHOW_G)
      : []
  const self = userId === fit?.userId
  const missingG = low.targetG - low.forecastG
  // «Mínimo»: el margen por debajo del objetivo desde el que ya no se avisa.
  const shakeReaches = !belowProteinTarget(low.forecastG + low.addedG, low.targetG)
  const shakeTitle = shakeReaches ? (self ? 'Llegas al mínimo' : 'Llega al mínimo') : self ? 'Te acercas más' : 'Se acerca más'
  const otherTitle = !dose
    ? `${self ? 'Come' : 'Puede comer'} ahora algo que sobra en casa:`
    : `Si no ${self ? 'te' : 'le'} apetece, algo que sobra en casa suma:`
  const later = date === todayISO(now) ? '' : 'Ese día '
  const who = self ? 'te faltan' : `a ${displayName} le faltan`
  const summary = `${later}${later ? who : who.charAt(0).toUpperCase() + who.slice(1)} ~${formatDecimal(missingG, 0)} g de proteína`
  const forecast = proteinLowTitle({ self, isToday: date === todayISO(now), name: displayName, forecastG: low.forecastG })

  return (
    <div role="group" aria-label="Aviso de proteína" data-meal-notice className={cn('flex flex-col gap-2.5 text-body', MEAL_NOTICE_CLASS)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center gap-2.5 rounded-inner text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-warning-soft text-warning">
          <Beef className="size-5" strokeWidth={1.9} aria-hidden />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-px tabular-nums">
          <span className="text-body leading-snug font-[650] break-words text-foreground">{summary}</span>{' '}
          <span className="text-label font-normal text-muted-foreground">Cómo solucionarlo</span>
        </span>
        <ChevronDown className={cn('size-5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} strokeWidth={1.9} aria-hidden />
      </button>
      <div id={panelId} hidden={!open} className={cn(open && 'flex flex-col gap-2.5')}>
        {open && (
          <>
            <p className="text-label font-normal tabular-nums text-muted-foreground">
              {forecast}. {self ? 'Tu' : 'Su'} objetivo es {formatDecimal(low.targetG, 0)}.
            </p>
            {dose && (
              <div className="flex flex-col items-start gap-1">
                <p className="text-label">{shakeTitle}</p>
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
                <p className="text-label font-normal tabular-nums text-muted-foreground">
                  +{formatDecimal(low.addedG, 0)} g de proteína · {leftText(missingG - low.addedG).toLowerCase()}
                </p>
              </div>
            )}
            {surplusLoading && <FitNowNoticeSkeleton />}
            {fit && proposals.length > 0 && (
              <div className="flex flex-col gap-2">
                <p>{otherTitle}</p>
                <FitNowProposals proposals={proposals} missingG={missingG} disabled={fit.busy} onAccept={(proposal) => void fit.accept(person, proposal)} />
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
          </>
        )}
      </div>
      {additions.error && (
        <p role="alert" className="text-body text-destructive">
          {additions.error}
        </p>
      )}
    </div>
  )
}
