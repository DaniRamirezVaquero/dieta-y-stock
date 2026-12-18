import { Undo2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { formatDayRecent } from '@/lib/dates'
import { formatDecimal, formatSigned } from '@/lib/decimal'
import { saveKcalCorrection, type Profile } from '@/lib/profiles'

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
    <Card>
      <CardTitle>Corrección de kcal</CardTitle>
      <p className="text-quantity tabular-nums">
        {formatSigned(correction, 0)}
        <small className="text-label font-normal text-muted-foreground"> kcal al día</small>
      </p>
      <p className="text-label font-normal text-muted-foreground">
        {profile.kcalCorrectionOn ? `Aceptada el ${formatDayRecent(profile.kcalCorrectionOn, today)} desde una propuesta de «Progreso». ` : 'Viene de una propuesta de «Progreso». '}
        Se suma a tu objetivo ({formatDecimal(Math.abs(correction), 0)} kcal {correction < 0 ? 'menos' : 'más'}). Al quitarla, el objetivo vuelve al de tu perfil.
      </p>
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
    </Card>
  )
}
