import { TriangleAlert } from 'lucide-react'

// El aviso «calabaza» de lo que no hay en casa; sin faltas no pinta nada.
export function ShortNotice({ count }: { count: number }) {
  if (count === 0) return null
  return (
    <p role="status" className="flex items-start gap-2 rounded-inner bg-warning-soft p-2.5 text-body text-warning-foreground">
      <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
      <span>{count === 1 ? 'Falta 1 ingrediente en casa' : `Faltan ${count} ingredientes en casa`}</span>
    </p>
  )
}
