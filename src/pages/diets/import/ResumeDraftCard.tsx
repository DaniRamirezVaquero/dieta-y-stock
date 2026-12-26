import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'

type ResumeDraftCardProps = {
  // Cuándo se guardó el borrador (ISO).
  savedAt: string
  onResume: () => void
  onDiscard: () => void
}

const whenText = (savedAt: string) =>
  new Date(savedAt).toLocaleString('es-ES', { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// Al volver a «Importar dieta» con una revisión a medias (mejora 63 B): se ofrece seguirla o empezar de cero.
export function ResumeDraftCard({ savedAt, onResume, onDiscard }: ResumeDraftCardProps) {
  const [asking, setAsking] = useState(false)
  return (
    <Card>
      <CardTitle>Tienes una revisión sin terminar</CardTitle>
      <CardDescription>Guardada el {whenText(savedAt)}. Con tus cambios tal como los dejaste.</CardDescription>
      {asking ? (
        <div role="group" aria-label="Descartar" className="flex flex-col gap-2 rounded-inner bg-secondary p-2.5">
          <p className="text-body">¿Descartarla? Perderás los cambios de la revisión.</p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="flex-1" onClick={() => setAsking(false)}>
              Conservarla
            </Button>
            <Button type="button" variant="destructive" className="flex-1" onClick={onDiscard}>
              Sí, descartar
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="button" className="flex-1" onClick={onResume}>
            Seguir con la revisión que dejaste
          </Button>
          <Button type="button" variant="outline" className="flex-1" onClick={() => setAsking(true)}>
            Descartarla
          </Button>
        </div>
      )}
    </Card>
  )
}
