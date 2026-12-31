import { Check, Info, Pause, Scale, SlidersHorizontal, Utensils } from 'lucide-react'
import { useEffect } from 'react'
import { backFrom } from '@/components/useBackTarget'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import type { DailyActivity } from '@/lib/activity'
import { addDays, formatDayRecent } from '@/lib/dates'
import { formatDecimal, formatSigned } from '@/lib/decimal'
import { PROPOSAL_INTERVAL_DAYS, type KcalProposal } from '@/lib/kcalProposal'
import type { Measurement, Profile } from '@/lib/profiles'
import type { TargetPeriod } from '@/lib/targetPeriods'
import { cn } from '@/lib/utils'
import { Link } from 'react-router'
import { profilePath, progressPath } from '@/routes/paths'
import { useKcalProposal, type KcalProfileChange } from './useKcalProposal'

type Props = {
  householdId: string
  userId: string
  profile: Profile | null
  measurements: Measurement[]
  periods: TargetPeriod[]
  activity: DailyActivity[] | null
  today: string
  // Verdadero si el veredicto habla de recomposición (la cintura o el % graso bajan con el peso quieto).
  recomposition: boolean
  canEdit: boolean
  // Falso cuando el admin mira la de otra persona.
  own?: boolean
  onProfileChange: (changes: KcalProfileChange) => void
  // Avisa de si hay una propuesta que decidir (lo anuncia la entrada a «Cómo ha ido»).
  onReady?: (ready: boolean) => void
}

const kcal = (value: number) => formatDecimal(value, 0)

function NoteRow({ icon: Icon, title, detail }: { icon: typeof Info; title: string; detail: string }) {
  return (
    <Card className="flex-row items-center gap-3">
      <Icon className="size-[22px] shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
      <span className="flex min-w-0 grow flex-col">
        <span className="text-body font-[650] [overflow-wrap:anywhere]">{title}</span>
        <span className="text-label font-normal text-muted-foreground [overflow-wrap:anywhere]">{detail}</span>
      </span>
    </Card>
  )
}

// «2.050 comidas + 88 por el ritmo = 2.138 gasto»: tres columnas, sin saltos de línea.
function Formula({ proposal }: { proposal: KcalProposal }) {
  const cell = 'flex min-w-0 flex-col items-center text-center leading-tight'
  const sign = proposal.rateKcal < 0 ? '−' : '+'
  return (
    <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-1.5 rounded-inner bg-secondary p-2.5 tabular-nums">
      <span className={cell}>
        <b className="text-[17px] whitespace-nowrap">{kcal(proposal.intakeKcal)}</b>
        <span className="text-label font-normal text-muted-foreground">comidas</span>
      </span>
      <span aria-hidden className="font-[650] text-muted-foreground">
        {sign}
      </span>
      <span className={cell}>
        <b className="text-[17px] whitespace-nowrap">{kcal(Math.abs(proposal.rateKcal))}</b>
        <span className="text-label font-normal text-muted-foreground">por el ritmo</span>
      </span>
      <span aria-hidden className="font-[650] text-muted-foreground">
        =
      </span>
      <span className={cell}>
        <b className="text-[17px] whitespace-nowrap text-primary">{kcal(proposal.spendKcal)}</b>
        <span className="text-label font-normal text-muted-foreground">gasto</span>
      </span>
    </div>
  )
}

type ReadyProps = {
  own?: boolean
  // Dónde se ve y se quita lo aceptado.
  profileHref?: string
  proposal: KcalProposal
  today: string
  saving: boolean
  error: string | null
  onAccept: () => void
  onDecline: () => void
  // En «Cómo ha ido» los botones van uno debajo del otro.
  stacked?: boolean
  note?: string
}

export function KcalProposalReady({ own = true, profileHref, proposal, today, saving, error, onAccept, onDecline, stacked = false, note }: ReadyProps) {
  return (
    <Card>
      <CardTitle>Propuesta de ajuste</CardTitle>
      <p>
        {own ? 'Con lo que has comido y cómo cambia tu peso, tu' : 'Con lo que ha comido y cómo cambia su peso, su'} gasto real ronda las <b className="tabular-nums">{kcal(proposal.spendKcal)} kcal</b>.
      </p>
      <Formula proposal={proposal} />
      <div className="flex flex-col items-start gap-0.5">
        <span className="text-label font-normal text-muted-foreground">Objetivo diario</span>
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-quantity tabular-nums">
            {kcal(proposal.currentKcal)} → {kcal(proposal.proposedKcal)}
            <small className="text-label font-normal text-muted-foreground"> kcal</small>
          </span>
          <Badge className="tabular-nums">{formatSigned(proposal.deltaKcal, 0)} kcal</Badge>
        </span>
      </div>
      <div className={cn('flex gap-2', stacked ? 'flex-col' : 'flex-wrap')}>
        <Button type="button" className={cn('min-h-11', !stacked && 'grow')} disabled={saving} onClick={onAccept}>
          <Check aria-hidden />
          Usar {kcal(proposal.proposedKcal)} kcal
        </Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={saving} onClick={onDecline}>
          Ahora no
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      <p className="text-label font-normal text-muted-foreground">
        {note ?? (
          <>
            Queda en{' '}
            {profileHref ? (
              <Link to={profileHref} state={backFrom(progressPath(), 'Progreso')} className="text-primary underline">
                el perfil
              </Link>
            ) : (
              'el perfil'
            )}
            , con su fecha, y se puede quitar. Si dices que no, la próxima propuesta llega como pronto el{' '}
            {formatDayRecent(addDays(today, PROPOSAL_INTERVAL_DAYS), today)}.
          </>
        )}
      </p>
    </Card>
  )
}

// «Propuesta de ajuste» (fase 43 E): cada 14 días como mucho, con 21 días de tendencia y casi todas las comidas apuntadas.
// Nada cambia solo: «Usar» deja la corrección en el perfil (con su fecha) y «Ahora no» la aparca hasta la siguiente ventana.
export function KcalProposalCard({ canEdit, own = true, onReady, ...input }: Props) {
  const { state, pending, saving, error, accept, decline } = useKcalProposal({ ...input, enabled: canEdit })
  const { profile, today } = input
  const ready = canEdit && !pending && state.kind === 'ready'
  useEffect(() => onReady?.(ready), [ready, onReady])

  if (!profile) return null

  // La corrección vigente, a la que lleva «Ver por qué» desde el perfil (también si se mira el de otra persona).
  const correction = profile.kcalCorrection ?? 0
  const accepted = correction !== 0 && (
    <NoteRow
      icon={SlidersHorizontal}
      title={`Corrección de ${formatSigned(correction, 0)} kcal en el objetivo`}
      detail={[
        profile.kcalCorrectionOn ? `Aceptada el ${formatDayRecent(profile.kcalCorrectionOn, today)}.` : null,
        'Salió de comparar lo comido con cómo cambiaba el peso. Se puede quitar en el perfil.',
        canEdit && !pending && state.kind === 'parked' ? `La siguiente propuesta, como pronto el ${formatDayRecent(state.nextOn, today)}.` : null,
      ]
        .filter(Boolean)
        .join(' ')}
    />
  )
  return (
    <>
      {accepted}
      {canEdit && !pending && proposalRow()}
    </>
  )

  function proposalRow() {
    if (!profile) return null
    switch (state.kind) {
      case 'parked':
        // Con corrección, la fecha ya va en su fila.
        return correction !== 0 ? null : <NoteRow icon={Pause} title="Propuesta de kcal aparcada" detail={`La siguiente llega como pronto el ${formatDayRecent(state.nextOn, today)}.`} />
      case 'moreWeighIns':
        return <NoteRow icon={Scale} title={own ? 'Pésate más días para poder proponerte algo' : 'Faltan pesajes para poder proponer algo'} detail={`${state.weighIns} de ${state.needed} pesajes en los últimos 21 días.`} />
      case 'moreDays':
        return (
          <NoteRow
            icon={Utensils}
            title={own ? 'Registra más días para poder proponerte algo' : 'Faltan días apuntados para poder proponer algo'}
            detail={`${state.logged} de ${state.window} días completos; hacen falta ${state.needed}.`}
          />
        )
      case 'fits':
        return <NoteRow icon={Check} title={own ? 'Tu objetivo encaja con tu gasto real' : 'Su objetivo encaja con su gasto real'} detail="No hay nada que cambiar por ahora." />
      case 'recomposition':
        return <NoteRow icon={Info} title={own ? 'No te proponemos bajar kcal' : 'No proponemos bajar kcal'} detail={`El peso apenas baja, pero ${own ? 'tu' : 'su'} cuerpo sí cambia: mira la cintura.`} />
      case 'ready': {
        const { proposal } = state
        return <KcalProposalReady own={own} profileHref={profilePath(input.userId)} proposal={proposal} today={today} saving={saving} error={error} onAccept={() => void accept(proposal)} onDecline={() => void decline()} />
      }
      default:
        return null
    }
  }
}
