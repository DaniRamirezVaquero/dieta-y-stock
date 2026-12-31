import { useState } from 'react'
import { Link } from 'react-router'
import { formatDayRecent } from '@/lib/dates'
import { formatSigned } from '@/lib/decimal'
import { saveKcalCorrection, type Profile } from '@/lib/profiles'
import { progressPath } from '@/routes/paths'

type Props = {
  householdId: string
  profile: Profile
  today: string
  canEdit: boolean
  // Falso si esa persona no comparte su progreso: no hay a dónde ir.
  showWhy: boolean
  onChange: (changes: Pick<Profile, 'kcalCorrection' | 'kcalCorrectionOn' | 'kcalProposalOn'>) => void
  // Lo que se acaba de quitar, para ofrecer «Deshacer» (la tarjeta desaparece con la corrección).
  onRemoved: (removed: { kcal: number; acceptedOn: string | null }) => void
}

// Fase 43 E: la corrección de kcal que dejó una propuesta aceptada, visible con su fecha y reversible. Solo sale si hay una.
export function KcalCorrectionCard({ householdId, profile, today, canEdit, showWhy, onChange, onRemoved }: Props) {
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
    else {
      onRemoved({ kcal: correction, acceptedOn: profile.kcalCorrectionOn ?? null })
      onChange(result.data)
    }
  }

  return (
    <div className="flex flex-col border-t border-border pt-3">
      <p className="text-body font-[650] tabular-nums">Corrección: {formatSigned(correction, 0)} kcal</p>
      <p className="text-label font-normal text-muted-foreground">
        {profile.kcalCorrectionOn ? `Aceptada el ${formatDayRecent(profile.kcalCorrectionOn, today)}.` : 'Viene de una propuesta de «Progreso».'} Ya está
        sumada en tu objetivo.
      </p>
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-6">
        {showWhy && (
          <Link
            to={progressPath(profile.userId)}
            className="flex min-h-11 items-center rounded-control text-body font-semibold text-primary focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring"
          >
            Ver por qué
          </Link>
        )}
        {canEdit && (
          <button
            type="button"
            className="min-h-11 rounded-control text-body font-semibold text-primary focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring disabled:opacity-60"
            disabled={saving}
            onClick={() => void remove()}
          >
            Quitar
          </button>
        )}
      </div>
    </div>
  )
}
