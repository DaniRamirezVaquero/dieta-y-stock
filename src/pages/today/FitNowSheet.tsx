import { Package, Plus, Snowflake, TriangleAlert, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useContext, useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { SHEET_MOTION, SHEET_OVERLAY } from '@/components/motion'
import { FitNowSheetSkeleton } from '@/components/screenSkeletons'
import { Button } from '@/components/ui/button'
import { formatDecimal } from '@/lib/decimal'
import { fitNow, pendingText, shortfallOf } from '@/lib/fitNow'
import { FIT_NOW_LOAD_FAILED } from '@/lib/fitNowData'
import type { MealConfirmation } from '@/lib/mealLogs'
import { extraMealPath, type DayScope } from '@/routes/paths'
import { FitNowContext, type FitNowApi } from './fitNowContext'
import { FitNowProposals } from './FitNowProposals'
import type { DayPerson, DayView } from './useDayPortions'

type Props = {
  view: DayView
  person: DayPerson | null
  confirmations: MealConfirmation[]
  scope: DayScope
  onClose: () => void
  // La hoja ya se ha ido del todo.
  onClosed?: () => void
}

function Missing({ who, proteinG, kcal, pending }: { who: string | null; proteinG: number; kcal: number; pending: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-inner bg-secondary p-3">
      <p className="text-label">{who ? `A ${who} le faltan hoy` : 'Hoy te faltan'}</p>
      <p className="flex flex-wrap items-baseline divide-x divide-border tabular-nums">
        {proteinG >= 1 && (
          <span className="pr-4">
            <span className="text-quantity">{formatDecimal(proteinG, 0)}</span>
            <span className="text-label font-normal text-muted-foreground"> g de proteína</span>
          </span>
        )}
        {kcal >= 1 && (
          <span className={proteinG >= 1 ? 'pl-4' : undefined}>
            <span className="text-quantity">{formatDecimal(kcal, 0)}</span>
            <span className="text-label font-normal text-muted-foreground"> kcal</span>
          </span>
        )}
      </p>
      <p className="text-label font-normal text-muted-foreground">{pending}</p>
    </div>
  )
}

function Body({ fit, view, person, confirmations, scope }: { fit: FitNowApi; view: DayView; person: DayPerson; confirmations: MealConfirmation[]; scope: DayScope }) {
  const shortfall = shortfallOf(view, person, confirmations, fit.today)
  const { state, request } = fit
  useEffect(() => request(), [request])
  if (!shortfall) return <p className="text-body">Hoy ya no te falta nada.</p>
  const self = person.member.userId === fit.userId
  const missing = <Missing who={self ? null : person.member.displayName} proteinG={shortfall.proteinG} kcal={shortfall.kcal} pending={pendingText(shortfall.pending)} />

  if (state.status === 'failed') {
    return (
      <>
        {missing}
        <p role="alert" className="text-body text-destructive">
          {FIT_NOW_LOAD_FAILED}
        </p>
        <Button type="button" variant="outline" onClick={fit.retry}>
          Reintentar
        </Button>
      </>
    )
  }
  if (state.status !== 'ready') {
    return (
      <>
        {missing}
        <FitNowSheetSkeleton />
      </>
    )
  }
  const { proposals, notReady } = fitNow({
    shortfall,
    surplus: state.data.surplus,
    candidates: state.data.candidates,
    foods: view.catalog.foods,
    shakeFoodId: person.profile?.shakeFoodId ?? null,
    excluded: person.exclusions?.own,
    today: fit.today,
  })
  return (
    <>
      {missing}
      {proposals.length > 0 ? (
        <FitNowProposals proposals={proposals} disabled={fit.busy} onAccept={(proposal) => void fit.accept(person, proposal)} />
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-section">No sobra nada que encaje</p>
          <p className="text-body text-muted-foreground">
            {shortfall.proteinLow
              ? 'No sobra ninguna fuente de proteína que encaje: lo demás no la cubre o está guardado para próximos días.'
              : 'Lo que hay en casa está guardado para las comidas de los próximos días.'}
          </p>
          <Button asChild variant="outline" className="min-h-11">
            <Link to={extraMealPath({ date: fit.today, scope })}>
              <Plus strokeWidth={1.9} aria-hidden />
              Añadir comida a mano
            </Link>
          </Button>
        </div>
      )}
      {fit.error && (
        <p role="alert" className="text-body text-destructive">
          {fit.error}
        </p>
      )}
      {notReady.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-border pt-3">
          <p className="text-label">También sobra, pero ahora no</p>
          <ul className="flex flex-col gap-1.5">
            {notReady.map((item) => {
              const Icon = item.kind === 'frozen' ? Snowflake : TriangleAlert
              return (
                <li key={item.foodId} className="flex items-start gap-2 text-body">
                  <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
                  <span className="min-w-0 break-words">
                    <b>{item.foodName}</b> <span className="text-muted-foreground">· {item.reason}</span>
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      {proposals.length > 0 && (
        <p className="flex items-start gap-2 text-label font-normal text-muted-foreground">
          <Package className="mt-0.5 size-4 shrink-0" strokeWidth={1.9} aria-hidden />
          Al tocar una, se apunta como comida puntual y sale del stock.
        </p>
      )}
    </>
  )
}

// Hoja inferior «Qué encaja ahora» de una persona.
export function FitNowSheet({ view, person, confirmations, scope, onClose, onClosed }: Props) {
  const fit = useContext(FitNowContext)
  // Al salir conserva lo que enseñaba, aunque ya no haya persona y el día se esté recargando.
  const last = useRef<{ person: DayPerson; view: DayView; confirmations: MealConfirmation[]; fit: FitNowApi } | null>(null)
  if (fit && person) last.current = { person, view, confirmations, fit }
  if (!fit) return null
  const body = last.current
  return (
    <Dialog.Root open={person !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={SHEET_OVERLAY} />
        <Dialog.Content
          aria-describedby={undefined}
          onCloseAutoFocus={onClosed}
          className={`${SHEET_MOTION} fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] max-w-[560px] flex-col gap-3 overflow-y-auto rounded-t-sheet bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-flotante`}
        >
          <div className="flex items-center gap-2">
            <Dialog.Title className="min-w-0 flex-1 text-section">Qué encaja ahora</Dialog.Title>
            <Dialog.Close asChild>
              <Button type="button" size="icon" variant="outline" aria-label="Cerrar">
                <X strokeWidth={1.9} aria-hidden />
              </Button>
            </Dialog.Close>
          </div>
          {body && <Body {...body} scope={scope} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
