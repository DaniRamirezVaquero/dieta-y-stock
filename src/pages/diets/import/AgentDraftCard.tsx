import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'

type AgentDraftCardProps = {
  // Cuándo la dejó el agente (ISO).
  createdAt: string
  onReview: () => void
  onDiscard: () => void
}

const whenText = (createdAt: string) =>
  new Date(createdAt).toLocaleString('es-ES', { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// Una dieta que dejó el agente por el MCP: se revisa y se guarda aquí, como cualquier importación.
export function AgentDraftCard({ createdAt, onReview, onDiscard }: AgentDraftCardProps) {
  const [asking, setAsking] = useState(false)
  return (
    <Card>
      <CardTitle>Tu asistente te ha dejado una dieta</CardTitle>
      <CardDescription>Dejada el {whenText(createdAt)}. No se guarda hasta que la revises y la guardes tú.</CardDescription>
      {asking ? (
        <div role="group" aria-label="Descartar" className="flex flex-col gap-2 rounded-inner bg-secondary p-2.5">
          <p className="text-body">¿Descartarla? Se borrará la dieta que dejó tu asistente.</p>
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
          <Button type="button" className="flex-1" onClick={onReview}>
            Revisar la dieta
          </Button>
          <Button type="button" variant="outline" className="flex-1" onClick={() => setAsking(true)}>
            Descartarla
          </Button>
        </div>
      )}
    </Card>
  )
}
