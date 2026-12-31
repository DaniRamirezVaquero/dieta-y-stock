import { useState } from 'react'
import { SwitchRow } from '@/components/SwitchRow'
import { Card } from '@/components/ui/card'
import { setProgressSharing } from '@/lib/household'

type Props = {
  householdId: string
  shares: boolean
  onChange: (shares: boolean) => void
}

// #339: si la otra persona de casa ve mi «Progreso». Solo en el perfil propio: ni el admin lo cambia por otra.
export function ProgressSharing({ householdId, shares, onChange }: Props) {
  // Lo que se está guardando, para que el interruptor responda al toque.
  const [saving, setSaving] = useState<boolean | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function change(next: boolean) {
    setSaving(next)
    setError(null)
    const result = await setProgressSharing(householdId, next)
    setSaving(null)
    if (result.error) setError(result.error.message)
    else onChange(next)
  }

  return (
    <>
      <h2 className="pt-[18px] pb-2 text-section">Tu progreso en casa</h2>
      <Card>
        <SwitchRow
          label="Compartir mi progreso"
          hint="En casa ven tu peso, tus medidas con sus notas y tu pestaña «Comida». Si lo apagas, tampoco pueden apuntarte medidas."
          checked={saving ?? shares}
          disabled={saving !== null}
          onChange={(next) => void change(next)}
        />
        <p className="text-label font-normal text-muted-foreground">Tus fotos y «Cómo ha ido» nunca se ven en casa.</p>
        {error && (
          <p role="alert" className="text-body text-destructive">
            {error}
          </p>
        )}
      </Card>
    </>
  )
}
