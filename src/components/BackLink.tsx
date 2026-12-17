import { ChevronLeft } from 'lucide-react'
import { Link } from 'react-router'

const BACK_CLASS =
  '-ml-2 inline-flex min-h-11 items-center gap-1 rounded-control px-2 text-label text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring'

export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className={BACK_CLASS}>
      <ChevronLeft className="size-4" strokeWidth={1.9} aria-hidden />
      {label}
    </Link>
  )
}

// Mismo aspecto que BackLink para volver dentro de un asistente, donde no hay ruta a la que ir.
export function BackButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} className={`${BACK_CLASS} self-start`}>
      <ChevronLeft className="size-4" strokeWidth={1.9} aria-hidden />
      {label}
    </button>
  )
}
