import { ChevronRight, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { backFrom } from '@/components/useBackTarget'
import { Button } from '@/components/ui/button'
import { formatDayRecent } from '@/lib/dates'
import { formatDecimal, formatSigned } from '@/lib/decimal'
import { saveKcalCorrection, type Profile } from '@/lib/profiles'
import { profilePath, progressPath } from '@/routes/paths'

type Props = {
  householdId: string
  profile: Profile
  today: string
  canEdit: boolean
  onChange: (changes: Pick<Profile, 'kcalCorrection' | 'kcalCorrectionOn' | 'kcalProposalOn'>) => void
}

// Fase 43 E: la corrección de kcal que dejó una propuesta aceptada, visible con su fecha y reversible. Solo sale si hay una.
export function KcalCorrectionCard({ householdId, profile, today, canEdit, onChange }: Props) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const correction = profile.kcalCorrection ?? 0
  if (correction === 0) return null

  async function remove() {
    setSaving(true)
    setError(null)
    const result = await saveKcalCorrection(householdId, profile.userId, 0, today)
    setSaving(false)
    if (result.error) setError(result.error.message)
    else onChange(result.data)
  }

  return (
    <div className="flex flex-col gap-2 rounded-inner bg-secondary px-3 py-2.5">
      <h3 className="text-section">Corrección de kcal</h3>
      <p className="text-quantity tabular-nums">
        {formatSigned(correction, 0)}
        <small className="text-label font-normal text-muted-foreground"> kcal al día</small>
      </p>
      <p className="text-label font-normal text-muted-foreground">
        {profile.kcalCorrectionOn ? `Aceptada el ${formatDayRecent(profile.kcalCorrectionOn, today)} desde una propuesta de «Progreso». ` : 'Viene de una propuesta de «Progreso». '}
        Ya está sumada al objetivo ({formatDecimal(Math.abs(correction), 0)} kcal {correction < 0 ? 'menos' : 'más'}). Al quitarla, el objetivo vuelve al de tu perfil.
      </p>
      <Link
        to={progressPath(profile.userId)}
        state={backFrom(profilePath(profile.userId), 'Perfil')}
        className="flex min-h-11 items-center gap-1 self-start rounded-control text-body font-semibold text-primary focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring"
      >
        Ver por qué en Progreso
        <ChevronRight className="size-5 shrink-0" strokeWidth={1.9} aria-hidden />
      </Link>
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      {canEdit && (
        <Button type="button" variant="outline" className="min-h-11 self-start" disabled={saving} onClick={() => void remove()}>
          <Undo2 aria-hidden />
          Quitar la corrección
        </Button>
      )}
    </div>
  )
}
