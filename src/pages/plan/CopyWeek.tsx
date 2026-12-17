import { useState } from 'react'
import { NativeSelect } from '@/components/NativeSelect'
import { Button } from '@/components/ui/button'
import { formatWeekRange } from '@/lib/dates'
import { copySourceWeeks } from '@/lib/planCopy'

type CopyWeekProps = {
  monday: string
  busy: boolean
  message: string | null
  error: string | null
  onCopy: (sourceMonday: string) => void
}

export function CopyWeek({ monday, busy, message, error, onCopy }: CopyWeekProps) {
  const sources = copySourceWeeks(monday)
  const [source, setSource] = useState(sources[0])
  // Al cambiar de semana el origen elegido deja de ser válido: se vuelve a la anterior.
  const current = sources.includes(source) ? source : sources[0]

  return (
    <div className="flex flex-col gap-3 pt-1">
      <NativeSelect
        label="Semana"
        value={current}
        onChange={setSource}
        options={sources.map((week) => ({ value: week, label: `Semana del ${formatWeekRange(week)}` }))}
        hint="Cambia las opciones elegidas de esta semana; lo marcado fuera no se toca."
      />
      <Button type="button" disabled={busy} onClick={() => onCopy(current)}>
        Copiar elecciones
      </Button>
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-body text-muted-foreground tabular-nums">
          {message}
        </p>
      )}
    </div>
  )
}
