import { Check, Info, Pause, Scale, Utensils } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import type { DailyActivity } from '@/lib/activity'
import { addDays, formatDayRecent } from '@/lib/dates'
import { formatDecimal, formatSigned } from '@/lib/decimal'
import { buildFoodReport } from '@/lib/foodProgress'
import { loadFoodRange } from '@/lib/foodProgressData'
import { buildKcalProposal, PROPOSAL_INTERVAL_DAYS, proposalPrecheck, type KcalProposal, type ProposalDay } from '@/lib/kcalProposal'
import type { RangeLoad } from '@/lib/mealRangeLoad'
import { saveKcalCorrection, saveProposalDeclined, type Measurement, type Profile } from '@/lib/profiles'
import { targetFor } from '@/lib/targets'
import type { TargetPeriod } from '@/lib/targetPeriods'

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
  onProfileChange: (changes: Pick<Profile, 'kcalCorrection' | 'kcalCorrectionOn' | 'kcalProposalOn'>) => void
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

type Loaded = { status: 'idle' } | { status: 'failed' } | { status: 'ready'; range: RangeLoad }

// «Propuesta de ajuste» (fase 43 E): cada 14 días como mucho, con 21 días de tendencia y casi todas las comidas apuntadas.
// Nada cambia solo: «Usar» deja la corrección en el perfil (con su fecha) y «Ahora no» la aparca hasta la siguiente ventana.
export function KcalProposalCard({ householdId, userId, profile, measurements, periods, activity, today, recomposition, canEdit, onProfileChange }: Props) {
  const [now] = useState(() => new Date(`${today}T12:00:00`))
  const status = useMemo(() => targetFor(profile, measurements, now, activity, periods), [profile, measurements, now, activity, periods])
  const early = useMemo(() => proposalPrecheck({ profile, measurements, periods, status, today }), [profile, measurements, periods, status, today])
  const [loaded, setLoaded] = useState<Loaded>({ status: 'idle' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const needsFood = canEdit && early === null

  useEffect(() => {
    if (!needsFood) return
    let active = true
    void loadFoodRange(householdId, today, now).then((result) => {
      if (active) setLoaded(result.error ? { status: 'failed' } : { status: 'ready', range: result.data })
    })
    return () => {
      active = false
    }
  }, [needsFood, householdId, today, now])

  const days = useMemo<ProposalDay[] | null>(
    () =>
      loaded.status === 'ready'
        ? buildFoodReport({ ...loaded.range, activity, userId, today, period: 'month', now }).days
        : null,
    [loaded, activity, userId, today, now],
  )
  const state = useMemo(
    () => (early ?? buildKcalProposal({ profile, measurements, periods, status, days, recomposition, today })),
    [early, profile, measurements, periods, status, days, recomposition, today],
  )

  if (!canEdit || !profile) return null
  if (early === null && days === null) return null

  async function accept(proposal: KcalProposal) {
    setSaving(true)
    setError(null)
    const result = await saveKcalCorrection(householdId, userId, proposal.correctionKcal, today)
    setSaving(false)
    if (result.error) setError(result.error.message)
    else onProfileChange(result.data)
  }

  async function decline() {
    setSaving(true)
    setError(null)
    const result = await saveProposalDeclined(householdId, userId, today)
    setSaving(false)
    if (result.error) setError(result.error.message)
    else onProfileChange({ kcalCorrection: profile?.kcalCorrection ?? 0, kcalCorrectionOn: profile?.kcalCorrectionOn ?? null, kcalProposalOn: result.data })
  }

  switch (state.kind) {
    case 'parked':
      return <NoteRow icon={Pause} title="Propuesta de kcal aparcada" detail={`La siguiente llega como pronto el ${formatDayRecent(state.nextOn, today)}.`} />
    case 'moreWeighIns':
      return <NoteRow icon={Scale} title="Pésate más días para poder proponerte algo" detail={`${state.weighIns} de ${state.needed} pesajes en los últimos 21 días.`} />
    case 'moreDays':
      return (
        <NoteRow
          icon={Utensils}
          title="Registra más días para poder proponerte algo"
          detail={`${state.logged} de ${state.window} días con todas las comidas apuntadas; hacen falta ${state.needed}.`}
        />
      )
    case 'fits':
      return <NoteRow icon={Check} title="Tu objetivo encaja con tu gasto real" detail="No hay nada que cambiar por ahora." />
    case 'recomposition':
      return <NoteRow icon={Info} title="No te proponemos bajar kcal" detail="El peso apenas baja, pero tu cuerpo sí cambia: mira la cintura." />
    case 'ready': {
      const { proposal } = state
      return (
        <Card>
          <CardTitle>Propuesta de ajuste</CardTitle>
          <p>
            Con lo que has comido y cómo cambia tu peso, tu gasto real ronda las <b className="tabular-nums">{kcal(proposal.spendKcal)} kcal</b>.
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
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="min-h-11 grow" disabled={saving} onClick={() => void accept(proposal)}>
              <Check aria-hidden />
              Usar {kcal(proposal.proposedKcal)} kcal
            </Button>
            <Button type="button" variant="outline" className="min-h-11" disabled={saving} onClick={() => void decline()}>
              Ahora no
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-body text-destructive">
              {error}
            </p>
          )}
          <p className="text-label font-normal text-muted-foreground">
            Queda en tu perfil, con su fecha, y lo puedes quitar. Si dices que no, la próxima propuesta llega como pronto el{' '}
            {formatDayRecent(addDays(today, PROPOSAL_INTERVAL_DAYS), today)}.
          </p>
        </Card>
      )
    }
    default:
      return null
  }
}
