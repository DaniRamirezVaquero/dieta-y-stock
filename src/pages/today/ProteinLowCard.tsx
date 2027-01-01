import { Beef, Plus } from 'lucide-react'
import { useContext, useEffect, useId, useState } from 'react'
import { Appear } from '@/components/Appear'
import { FitNowNoticeSkeleton } from '@/components/screenSkeletons'
import { Button } from '@/components/ui/button'
import { todayISO } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import { fitNow, shortfallOf } from '@/lib/fitNow'
import { shakeReplaces } from '@/lib/dayPortions'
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
import { ShakeChoiceButtons } from './ShakeChoiceButtons'
import { MealNoticeRow, ROW_ACTION_CLASS } from './MealNoticeRow'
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
  // La tarjeta ya está teñida (terminada).
  tinted?: boolean
  // Vista «Mi día»: los mensajes no nombran a la persona.
  mine?: boolean
}

// Aviso del mismo día (fase 36 C): la previsión de proteína queda por debajo del objetivo. Propone el batido (o subir el
// que ya llevaba el plan) y, si ni así llega, qué añadir de lo que hay en casa. Un solo botón principal: el aviso usa «outline».
// Es una fila de la tarjeta de comida: el batido se añade desde ella y, al tocarla, sale el resto.
export function ProteinLowCard({ view, person, meal: cardMeal, confirmations, date, now, additions, tinted, mine }: Props) {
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
  if (!low || !shown) return <Appear show={false}>{null}</Appear>
  const { dose, meal } = low
  const swap = dose && !low.upgrade ? (low.swap ?? null) : null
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
  const shakeResult = shakeReaches ? (self ? 'llegas al mínimo' : 'llega al mínimo') : self ? 'te acercas más' : 'se acerca más'
  const otherTitle = !dose
    ? `${self ? 'Come' : 'Puede comer'} ahora algo que sobra en casa:`
    : `Si no ${self ? 'te' : 'le'} apetece, algo que sobra en casa suma:`
  const later = date === todayISO(now) ? '' : 'Ese día '
  const who = self ? 'te faltan' : `a ${displayName} le faltan`
  const summary = `${later}${later ? who : who.charAt(0).toUpperCase() + who.slice(1)} ~${formatDecimal(missingG, 0)} g de proteína`
  const forecast = proteinLowTitle({ self, isToday: date === todayISO(now), name: displayName, forecastG: low.forecastG })

  const addShake = () => {
    if (!dose) return
    // Subir conserva el modo del batido puesto; uno nuevo sin elección posible acompaña a la comida.
    const replacesMeal = low.upgrade && person.profile ? shakeReplaces(person.profile, meal, current) : false
    const input = { date, meal, userId, foodId: dose.foodId, grams: dose.grams, kind: 'shake' as const, proposed: true, replacesMeal }
    const who = { name: displayName, meal, self: mine }
    if (low.upgrade) additions.raiseShake(who, input, current, doseText(dose.grams))
    else additions.add(who, input, 'Batido')
  }
  const pickShake = (picked: { foodId: string; grams: number }, replacesMeal: boolean) =>
    additions.add(
      { name: displayName, meal, self: mine },
      { date, meal, userId, foodId: picked.foodId, grams: picked.grams, kind: 'shake', proposed: true, replacesMeal },
      'Batido',
    )
  const shakeDetail = swap
    ? `Elige cómo tomar un batido para ${shakeReaches ? 'llegar' : 'acercarte'}`
    : dose
    ? `${low.upgrade ? 'Subiendo el batido a' : 'Con un batido de'} ${doseText(dose.grams)} ${shakeResult}`
    : 'Cómo solucionarlo'

  return (
    <Appear show>
    <div role="group" aria-label="Aviso de proteína" className="flex flex-col">
      <MealNoticeRow
        icon={Beef}
        urgent
        name={summary}
        detail={shakeDetail}
        expanded={open}
        controls={panelId}
        onToggle={() => setOpen((value) => !value)}
        action={
          dose && !swap && (
            <Button
              type="button"
              variant="ghost"
              disabled={additions.busy}
              aria-label={`${low.upgrade ? 'Subir el batido' : 'Añadir batido'} · ${doseText(dose.grams)}`}
              className={ROW_ACTION_CLASS}
              onClick={addShake}
            >
              {low.upgrade ? (
                'Subir batido'
              ) : (
                <>
                  <Plus strokeWidth={2.2} aria-hidden />
                  Batido
                </>
              )}
            </Button>
          )
        }
      />
      {dose && swap && (
        <ShakeChoiceButtons
          choices={{ add: dose, swap }}
          meal={meal}
          prefersSwap={person.profile?.shakeReplacesMeal ?? false}
          name={mine ? undefined : displayName}
          disabled={additions.busy}
          onPick={pickShake}
        />
      )}
      <div id={panelId} hidden={!open} className={cn(open && 'mb-2 flex flex-col gap-2 rounded-inner p-2.5 text-body', tinted ? 'bg-card' : 'bg-secondary')}>
        {open && (
          <>
            <p className="text-label font-normal tabular-nums text-muted-foreground">
              {forecast}. {self ? 'Tu' : 'Su'} objetivo es {formatDecimal(low.targetG, 0)}.
            </p>
            {dose && !swap && (
              <p className="text-label font-normal tabular-nums text-muted-foreground">
                El batido suma +{formatDecimal(low.addedG, 0)} g de proteína · {leftText(missingG - low.addedG).toLowerCase()}
              </p>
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
    </Appear>
  )
}
